# A leftover process: own session, parent pid 1, closed stdio. Writes its pid to the file.
# "tidy" cleans up for 1.5 s on SIGTERM and writes <file>.done; "stubborn" ignores SIGTERM.
# "parent" is tidy, but 1 s into its cleanup it starts a late process that writes <file>.late
# (its pid) and, after its own cleanup, <file>.late.done.
use strict;
use warnings;
use POSIX ();

my ($pid_file, $kind) = @ARGV;
fork and exit;
POSIX::setsid();
fork and exit;

# The handler only sets a flag: a fork inside it would leave SIGTERM blocked in the child.
my $asked = 0;
$SIG{TERM} = $kind eq "stubborn" ? "IGNORE" : sub { $asked = 1 };
my $term = POSIX::SigSet->new(POSIX::SIGTERM);

sub note {
  my ($file) = @_;
  open my $out, ">", "$file.tmp" or exit 1;
  print $out $$;
  close $out;
  rename "$file.tmp", $file;
}
sub wait_for_term { sleep 600 until $asked }
sub work { select undef, undef, undef, $_[0] }

close STDIN;
close STDOUT;
close STDERR;
note($pid_file);
wait_for_term();
if ($kind eq "tidy") {
  work(1.5);
} else {
  work(1);
  # Blocked, so that a SIGTERM for the child waits until the child can take it.
  POSIX::sigprocmask(POSIX::SIG_BLOCK(), $term);
  if (!fork) {
    $asked = 0;
    POSIX::sigprocmask(POSIX::SIG_UNBLOCK(), $term);
    note("$pid_file.late");
    wait_for_term();
    work(1.5);
    note("$pid_file.late.done");
    exit;
  }
  POSIX::sigprocmask(POSIX::SIG_UNBLOCK(), $term);
  work(0.5);
}
note("$pid_file.done");
