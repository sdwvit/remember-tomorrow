set pagination off
set confirm off
handle SIGSEGV nostop noprint pass
handle SIGUSR1 nostop noprint pass
handle SIGALRM nostop noprint pass
source /home/sdwvit/MX500-900/games/Remember Tomorrow/web/src/engine/fixtures/months_randlog.py
run
