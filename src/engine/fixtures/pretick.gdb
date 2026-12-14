set pagination off
set confirm off
handle SIGSEGV nostop noprint pass
handle SIGUSR1 nostop noprint pass
handle SIGALRM nostop noprint pass
tbreak g_0042f1e0
commands
silent
shell touch /tmp/rtw2/g/stop_pre
shell while [ ! -f /tmp/rtw2/g/go_pre ]; do sleep 0.05; done
tbreak g_00425000
commands
silent
shell touch /tmp/rtw2/g/stop_post
shell while [ ! -f /tmp/rtw2/g/go_post ]; do sleep 0.05; done
continue
end
continue
end
run
