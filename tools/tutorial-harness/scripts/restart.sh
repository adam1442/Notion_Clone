for p in $(pgrep -f 'driver\.mjs|bridge\.mjs|chrome-headless|ShopDemo\.dll|ProfilerHost'); do kill $p 2>/dev/null; done; sleep 2
cd /tmp/kk && OUT=/home/user/sandbox/src/assets/shots setsid nohup node tools/tutorial-harness/driver.mjs > /tmp/driver.log 2>&1 &
cd /tmp/kk && setsid nohup node tools/tutorial-harness/bridge.mjs > /tmp/bridge.log 2>&1 &
pgrep -f 'http\.server' >/dev/null || (cd /tmp/dist && setsid nohup python3 -m http.server 4599 --bind 127.0.0.1 > /tmp/http.log 2>&1 &)
sleep 3
