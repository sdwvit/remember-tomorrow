set pagination off
set confirm off
handle SIGSEGV nostop noprint pass
handle SIGUSR1 nostop noprint pass
handle SIGALRM nostop noprint pass
tbreak g_0042f1e0
commands
silent
source /home/sdwvit/MX500-900/games/Remember Tomorrow/web/src/engine/fixtures/planner_oracle.py
continue
end
run
