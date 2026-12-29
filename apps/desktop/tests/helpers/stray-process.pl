# A leftover process: own session, parent pid 1, closed stdio. Writes its pid to the file.
# "tidy" cleans up for 1.5 s on SIGTERM and writes <file>.done; otherwise SIGTERM is ignored.
use strict;
use warnings;
use POSIX ();

my ($pid_file, $kind) = @ARGV;
fork and exit;
POSIX::setsid();
fork and exit;
$SIG{TERM} = ($kind // "") eq "tidy"
  ? sub {
      select(undef, undef, undef, 1.5);
      open my $done, ">", "$pid_file.done" or POSIX::_exit(1);
      close $done;
      POSIX::_exit(0);
    }
  : "IGNORE";
close STDIN;
close STDOUT;
close STDERR;
open my $out, ">", "$pid_file.tmp" or exit 1;
print $out $$;
close $out;
rename "$pid_file.tmp", $pid_file;
sleep 600;
