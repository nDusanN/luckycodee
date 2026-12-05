from pathlib import Path
root=Path(__file__).resolve().parents[1]
html=(root/"lucky-kodee.html").read_text()
html=html.replace("<script>","<script>let cb; window.requestAnimationFrame = f => (cb = f, 1);</script><script>",1)
key="        resizeCanvas();\n        placePlayers();\n        draw();\n        requestAnimationFrame(frame);"
assert html.count(key)==1
html=html.replace(key,key+"""
        const check = (value, message) => { if (!value) throw Error(message); };
        const product = name => products.find(item => item.name === name);
        let stamp = performance.now();
        const frames = count => { while (count--) cb(stamp += 45); };
        const press = (code, target = document.body) => target.dispatchEvent(new KeyboardEvent("keydown",{code,bubbles:true,cancelable:true}));
        const collect = (name, x, y) => {
          tokens = [{product:product(name), x,y,bornAt:elapsed}];
          collectTokens();
        };
        try {
          check(products.length === 12 && !home.hidden, "catalog and lobby");
          check(products.every(p => p.src.startsWith("data:image/svg+xml")),"embedded images");
          press("Space");
          check(phase === "running" && home.hidden,"game starts");
          collect("Air",players[0].x,players[0].y);
          check(players[0].score===1 && LuckyPowers.step(players[0],1,0,elapsed,.01).speed>250,"Air speed");
          check(LuckyPowers.step(players[0],0,0,elapsed,.01).dx===0,"idle stays put");
          activateClone(players[1]);
          players[1].x -= 110;
          collect("PyCharm",players[1].clone.x,players[1].clone.y);
          check(players[1].score===1 && players[1].power==="PyCharm","clone ownership");
          check(LuckyPowers.step(players[1],1,0,elapsed+.2,.01).dy!==0,"PyCharm sway");
          check(LuckyPowers.step(players[1],1,0,elapsed+4,.01).speed===250,"expiry");
          collect("CLion",players[0].x,players[0].y);
          check(LuckyPowers.step(players[0],1,0,elapsed,.01).speed>400,"CLion dash");
          check(LuckyPowers.step(players[0],1,0,elapsed+.6,.01).speed===250,"dash ends");
          tokens=[];
          nextWaveAt=99;
          pendingWave=null;
          frames(680);
          check(phase==="finished"&&roundWinner===0&&stickers===1,"winner gets one");
          press("Space");
          check(!final.hidden&&puzzleRoot.querySelectorAll("button[data-tile-index]").length===15,"final 3x5");
          const tile=i=>puzzleRoot.querySelector(`button[data-tile-index="${i}"]`);
          press("Space",tile(6));
          check(phase==="finished","tile keyboard cannot restart");
          [0,1,2].forEach(i=>tile(i).click());
          check(!tile(0).disabled,"wrong trio can be retried");
          [0,1,2,6,7,8].forEach(i=>tile(i).click());
          check(tile(7).disabled&&stickers===1,"wildcard solved without effect on stickers");
          yes.click(); yes.click(); no.click();
          check(stickers===2&&yes.disabled&&no.disabled,"correct answer adds exactly one");
          redeem.click(); redeem.click();
          check(claimed&&stickers===2,"handoff keeps correct total");
          startButton.click();
          players[0].score=1; endRound(); openFinal();
          yes.click();
          check(stickers===1,"wrong answer cannot remove victory sticker");
          startButton.click();
          endRound();
          check(roundWinner===null&&finalButton.hidden&&final.hidden&&stickers===0,"draw does not award");
          document.body.dataset.result = "passed";
        } catch(error) {
          document.body.dataset.result = "failed: "+error.message;
        }
""")
(root/"test"/"browser.html").write_text(html)
