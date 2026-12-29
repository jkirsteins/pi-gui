// Ends the processes of pi-gui's coalition. Usage:
//   watch <mainPid> <recordsDir>        waits for main to exit, then ends its coalition
//   end <coalitionId> <sparePid>...     ends a coalition now, except the spared processes
#include <dirent.h>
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
struct unique_info { uint8_t uuid[16]; uint64_t id, parent_id, reserved[3]; };
struct coalition_info { uint64_t id[2]; uint64_t reserved[3]; };  // [0] resource, [1] jetsam

#define GRACE_SECONDS 2.0
#define LIMIT_SECONDS 4.0
#define MAX_MEMBERS 16384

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

static uint64_t unique_id(pid_t pid) {
  struct unique_info info;
  return proc_pidinfo(pid, PIDUNIQIDENTIFIERINFO, 0, &info, sizeof info) == (int)sizeof info ? info.id : 0;
}

static pid_t parent_of(pid_t pid) {
  struct proc_bsdshortinfo info;
  return proc_pidinfo(pid, PROC_PIDT_SHORTBSDINFO, 0, &info, sizeof info) == (int)sizeof info
             ? (pid_t)info.pbsi_ppid : -1;
}

static int members(uint64_t coalition, pid_t *out) {
  static pid_t all[MAX_MEMBERS];
  int count = proc_listallpids(all, sizeof all), found = 0;
  for (int i = 0; i < count; i++)
    if (all[i] > 1 && coalition_of(all[i]) == coalition) out[found++] = all[i];
  return found;
}

// launchd runs and ends XPC services itself, and would restart one that is killed.
static bool is_xpc_service(pid_t pid) {
  char path[PROC_PIDPATHINFO_MAXSIZE] = "";
  return parent_of(pid) == 1 && proc_pidpath(pid, path, sizeof path) > 0 &&
         strstr(path, ".xpc/Contents/MacOS/") != NULL;
}

// The coalition main leads, or 0: launchd started main, and no member is older than main.
static uint64_t owned_coalition(pid_t main_pid) {
  uint64_t coalition = coalition_of(main_pid), main_id = unique_id(main_pid);
  if (!coalition || !main_id || parent_of(main_pid) != 1) return 0;
  static pid_t pids[MAX_MEMBERS];
  int count = members(coalition, pids);
  for (int i = 0; i < count; i++) {
    uint64_t id = unique_id(pids[i]);
    if (id && id < main_id) return 0;
  }
  return coalition;
}

static bool contains(const pid_t *pids, int count, pid_t pid) {
  for (int i = 0; i < count; i++) if (pids[i] == pid) return true;
  return false;
}

// SIGTERM once per process, SIGKILL after the grace period. True when nothing is left.
static bool end_coalition(uint64_t coalition, const pid_t *spare, int spare_count) {
  static pid_t pids[MAX_MEMBERS];
  static uint64_t asked[MAX_MEMBERS];
  int asked_count = 0;
  double start = now();
  for (;;) {
    double elapsed = now() - start;
    int count = members(coalition, pids), left = 0;
    for (int i = 0; i < count; i++) {
      pid_t pid = pids[i];
      if (pid == getpid() || contains(spare, spare_count, pid) || is_xpc_service(pid)) continue;
      uint64_t id = unique_id(pid);
      bool was_asked = false;
      for (int j = 0; j < asked_count; j++) if (asked[j] == id) was_asked = true;
      int sent = 0;
      if (elapsed >= GRACE_SECONDS) sent = kill(pid, SIGKILL);
      else if (!was_asked) {
        sent = kill(pid, SIGTERM);
        if (asked_count < MAX_MEMBERS) asked[asked_count++] = id;
      } else sent = kill(pid, 0);
      if (sent == 0) left++;
    }
    if (left == 0) return true;
    if (elapsed >= LIMIT_SECONDS) return false;
    usleep(20000);
  }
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
  close(openat(dir, own, O_CREAT | O_WRONLY, 0600));
  printf("%llu\n", coalition);
  fflush(stdout);
  freopen("/dev/null", "w", stdout);

  DIR *records = fdopendir(dup(dir));
  struct dirent *entry;
  while (records && (entry = readdir(records))) {
    const char *dash = strrchr(entry->d_name, '-');
    if (entry->d_name[0] == '.' || !dash || strcmp(entry->d_name, own) == 0) continue;
    uint64_t earlier = strtoull(dash + 1, NULL, 10);
    bool same_boot = strncmp(entry->d_name, boot, strlen(boot)) == 0;
    if (!same_boot || !earlier || end_coalition(earlier, NULL, 0)) unlinkat(dir, entry->d_name, 0);
  }

  if (kevent(queue, NULL, 0, &event, 1, NULL) < 1) return 1;
  if (end_coalition(coalition, NULL, 0)) unlinkat(dir, own, 0);
  return 0;
}

int main(int argc, char **argv) {
  if (argc == 4 && strcmp(argv[1], "watch") == 0) return watch(atoi(argv[2]), argv[3]);
  if (argc >= 3 && strcmp(argv[1], "end") == 0) {
    pid_t *spare = calloc(argc, sizeof *spare);
    for (int i = 3; i < argc; i++) spare[i - 3] = atoi(argv[i]);
    uint64_t coalition = strtoull(argv[2], NULL, 10);
    return coalition && end_coalition(coalition, spare, argc - 3) ? 0 : 1;
  }
  return 64;
}
