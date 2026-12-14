set pagination off
set confirm off
set $ns = 0
handle SIGSEGV nostop noprint pass
handle SIGUSR1 nostop noprint pass
handle SIGALRM nostop noprint pass
break rand
commands
silent
printf "R %x\n", *(unsigned int*)$esp
continue
end
disable 1
break srand
commands
silent
set $ns = $ns + 1
printf "S %x %u\n", *(unsigned int*)$esp, *(unsigned int*)($esp+4)
if $ns >= 2
  enable 1
end
continue
end
run
