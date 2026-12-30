// Ends the processes of pi-gui's coalition. Usage:
//   watch <mainPid> <recordsDir>        waits for main to exit, then ends its coalition
//   end <coalitionId> <sparePid>...     ends a coalition now, except the spared processes
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <libproc.h>
#include <signal.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/event.h>
#include <sys/sysctl.h>
#include <time.h>
#include <unistd.h>

// Private flavors of proc_pidinfo, from XNU's bsd/sys/proc_info_private.h.
#define PIDUNIQIDENTIFIERINFO 17
#define PIDCOALITIONINFO 20
// parent_id becomes launchd's when the parent exits before this process calls exec. parent_version does not.
struct identity { uint8_t uuid[16]; uint64_t id, parent_id; int32_t version, parent_version; uint64_t reserved[2]; };
struct coalition_info { uint64_t id[2]; uint64_t reserved[3]; };  // [0] resource, [1] jetsam

// Not in every macOS that pi-gui supports.
extern int proc_signal_with_audittoken(audit_token_t *, int) __attribute__((weak_import));

#define GRACE_SECONDS 2.0   // for each process, from its own SIGTERM
#define FORCE_SECONDS 6.0   // a process first seen later than this gets SIGKILL at once
#define LIMIT_SECONDS 8.0
#define TICK_NS 20000000
#define MAX_PIDS 16384
#define MAX_TARGETS 256

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec / 1e9;
}

// macOS reuses the resource coalition for a later launch of the same app; the jetsam one is new per launch.
static uint64_t coalition_of(pid_t pid) {
  struct coalition_info info;
  return proc_pidinfo(pid, PIDCOALITIONINFO, 0, &info, sizeof info) == (int)sizeof info ? info.id[1] : 0;
}

static bool identify(pid_t pid, struct identity *out) {
  return proc_pidinfo(pid, PIDUNIQIDENTIFIERINFO, 0, out, sizeof *out) == (int)sizeof *out;
}

static pid_t parent_of(pid_t pid) {
  struct proc_bsdshortinfo info;
  return proc_pidinfo(pid, PROC_PIDT_SHORTBSDINFO, 0, &info, sizeof info) == (int)sizeof info
             ? (pid_t)info.pbsi_ppid : -1;
}

// launchd runs and ends XPC services itself, and would restart one that is killed.
static bool is_xpc_service(pid_t pid) {
  char path[PROC_PIDPATHINFO_MAXSIZE] = "";
  return parent_of(pid) == 1 && proc_pidpath(pid, path, sizeof path) > 0 &&
         strstr(path, ".xpc/Contents/MacOS/") != NULL;
}

// The coalition main leads, or 0. launchd makes a coalition for each app it starts itself.
static uint64_t owned_coalition(pid_t main_pid) {
  struct identity main_process, launchd;
  if (!identify(main_pid, &main_process) || !identify(1, &launchd)) return 0;
  bool started_by_launchd =
      main_process.parent_id == launchd.id && main_process.parent_version == launchd.version;
  return started_by_launchd ? coalition_of(main_pid) : 0;
}

// The kernel compares the version, so a new process that got the pid is never signalled.
// False when the process belongs to another user and cannot be ended.
static bool send_signal(pid_t pid, const struct identity *process, int sig) {
  if (proc_signal_with_audittoken) {
    audit_token_t token = {{0}};
    token.val[5] = (unsigned)pid;
    token.val[7] = (unsigned)process->version;
    return proc_signal_with_audittoken(&token, sig) != EPERM;  // returns the error, does not set errno
  }
  struct identity current;
  if (!identify(pid, &current) || current.id != process->id) return true;
  return kill(pid, sig) == 0 || errno != EPERM;
}

struct target { uint64_t coalition; double start; char record[128]; bool done, ended; };
static struct target targets[MAX_TARGETS];
static int target_count;
static struct { uint64_t id; double at; bool allowed; } asked[MAX_PIDS];
static int asked_count;

static bool add_target(uint64_t coalition, const char *record) {
  if (target_count == MAX_TARGETS) return false;
  struct target *target = &targets[target_count++];
  target->coalition = coalition;
  target->start = now();
  snprintf(target->record, sizeof target->record, "%s", record);
  return true;
}

// True while the process can still end.
static bool end_process(pid_t pid, const struct identity *process, double elapsed) {
  for (int i = 0; i < asked_count; i++) {
    if (asked[i].id != process->id) continue;
    if (!asked[i].allowed) return false;
    return now() - asked[i].at < GRACE_SECONDS || send_signal(pid, process, SIGKILL);
  }
  if (elapsed >= FORCE_SECONDS || asked_count == MAX_PIDS) return send_signal(pid, process, SIGKILL);
  bool allowed = send_signal(pid, process, SIGTERM);
  asked[asked_count].id = process->id;
  asked[asked_count].at = now();
  asked[asked_count++].allowed = allowed;
  return allowed;
}

// One pass over all targets together, so that a slow one does not hold up another. True while one is left.
static bool end_targets(const pid_t *spare, int spare_count, int records) {
  static pid_t pids[MAX_PIDS];
  int left[MAX_TARGETS] = {0};
  bool active = false;
  for (int i = 0; i < target_count; i++) active |= !targets[i].done;
  if (!active) return false;
  int count = proc_listallpids(pids, sizeof pids);
  for (int i = 0; i < count; i++) {
    pid_t pid = pids[i];
    bool skip = pid <= 1 || pid == getpid();
    for (int j = 0; j < spare_count; j++) skip |= spare[j] == pid;
    // The identity is read before the coalition: if the pid changes hands in between, the signal fails.
    struct identity process;
    if (skip || !identify(pid, &process)) continue;
    uint64_t coalition = coalition_of(pid);
    for (int j = 0; j < target_count; j++) {
      if (targets[j].done || targets[j].coalition != coalition) continue;
      if (!is_xpc_service(pid) && end_process(pid, &process, now() - targets[j].start)) left[j]++;
      break;
    }
  }
  active = false;
  for (int j = 0; j < target_count; j++) {
    struct target *target = &targets[j];
    if (target->done) continue;
    target->ended = left[j] == 0;
    target->done = target->ended || now() - target->start >= LIMIT_SECONDS;
    if (target->ended && records >= 0) unlinkat(records, target->record, 0);
    active |= !target->done;
  }
  return active;
}

static int watch(pid_t main_pid, const char *records_dir) {
  int signals[] = {SIGTERM, SIGHUP, SIGINT, SIGPIPE};
  for (int i = 0; i < 4; i++) signal(signals[i], SIG_IGN);
  int queue = kqueue();
  struct kevent event;
  EV_SET(&event, main_pid, EVFILT_PROC, EV_ADD | EV_ONESHOT, NOTE_EXIT, 0, 0);
  if (kevent(queue, &event, 1, NULL, 0, NULL) < 0) return 1;
  uint64_t coalition = owned_coalition(main_pid);
  if (!coalition) return 0;

  char boot[64] = "";
  size_t size = sizeof boot;
  if (sysctlbyname("kern.bootsessionuuid", boot, &size, NULL, 0) != 0) return 1;
  char own[128];
  snprintf(own, sizeof own, "%s-%llu", boot, coalition);
  int dir = open(records_dir, O_RDONLY | O_DIRECTORY);
  if (dir < 0) return 1;
  int record = openat(dir, own, O_CREAT | O_WRONLY, 0600);
  if (record < 0) return 1;
  close(record);
  printf("%llu\n", coalition);
  fflush(stdout);
  freopen("/dev/null", "w", stdout);

  DIR *records = fdopendir(dup(dir));
  struct dirent *entry;
  // One place stays free for main's own coalition.
  while (records && target_count < MAX_TARGETS - 1 && (entry = readdir(records))) {
    const char *dash = strrchr(entry->d_name, '-');
    if (entry->d_name[0] == '.' || !dash || strcmp(entry->d_name, own) == 0) continue;
    uint64_t earlier = strtoull(dash + 1, NULL, 10);
    bool same_boot = strncmp(entry->d_name, boot, strlen(boot)) == 0;
    if (same_boot && earlier) add_target(earlier, entry->d_name);
    else unlinkat(dir, entry->d_name, 0);
  }

  const struct timespec tick = {0, TICK_NS};
  for (bool main_runs = true;;) {
    bool active = end_targets(NULL, 0, dir);
    if (!main_runs) {
      if (!active) return 0;
      nanosleep(&tick, NULL);
      continue;
    }
    int events = kevent(queue, NULL, 0, &event, 1, active ? &tick : NULL);
    if (events < 0 && errno != EINTR) return 1;
    if (events > 0) {
      main_runs = false;
      add_target(coalition, own);
    }
  }
}

int main(int argc, char **argv) {
  if (argc == 4 && strcmp(argv[1], "watch") == 0) return watch(atoi(argv[2]), argv[3]);
  if (argc >= 3 && strcmp(argv[1], "end") == 0) {
    pid_t *spare = calloc(argc, sizeof *spare);
    for (int i = 3; i < argc; i++) spare[i - 3] = atoi(argv[i]);
    uint64_t coalition = strtoull(argv[2], NULL, 10);
    if (!coalition) return 1;
    add_target(coalition, "");
    const struct timespec tick = {0, TICK_NS};
    while (end_targets(spare, argc - 3, -1)) nanosleep(&tick, NULL);
    return targets[0].ended ? 0 : 1;
  }
  return 64;
}
