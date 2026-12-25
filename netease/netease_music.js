(function () {
  const COOKIE_KEY = "netease_music_cookie";
  const UID_KEY = "netease_music_uid";
  const BASE = "https://music.163.com";
  const LAST_KEYS = {
    daily: "netease_music_last_checkin",
    yunbei: "netease_music_last_yunbei",
    vip: "netease_music_last_vip",
    listen: "netease_music_last_listen",
    browse: "netease_music_last_browse",
    games: "netease_music_last_games",
    reserve: "netease_music_last_reserve"
  };
  const GAMES = [
    { name: "刮刮乐", id: 4274502, source: "AD_INCOME_SCRATCH" },
    { name: "翻卡", id: 4268502, source: "AD_INCOME_RAFFLE_FLIP" },
    { name: "扭蛋", id: 4236504, source: "AD_INCOME_GASHAPON" }
  ];

  function localDate() {
    const d = new Date();
    const p = n => (n < 10 ? "0" + n : "" + n);
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function notify(subtitle, body) {
    try { $notification.post("网易云音乐自动签到", subtitle || "", body || ""); } catch (e) {}
  }
  function headersFor(cookie) {
    return {
      Cookie: cookie,
      "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      Referer: "https://music.163.com/",
      Accept: "*/*"
    };
  }
  function request(method, path, cookie, body) {
    return new Promise(resolve => {
      const headers = headersFor(cookie);
      const opts = { url: BASE + path, headers };
      if (method === "POST") {
        headers["Content-Type"] = "application/x-www-form-urlencoded";
        opts.body = body || "";
      }
      const cb = (error, response, data) => resolve({ error, status: response ? response.status : 0, data: data || "" });
      if (method === "POST") $httpClient.post(opts, cb); else $httpClient.get(opts, cb);
    });
  }
  function parse(data) { try { return JSON.parse(data); } catch (e) { return null; } }
  function fakeMessage(msg) { return /暂不支持|未登录|请登录|已失效|失败|异常|错误|系统错误/.test(String(msg || "")); }
  function isDone(body) {
    if (!body || typeof body !== "object") return false;
    const msg = String(body.message || body.msg || "");
    if (fakeMessage(msg)) return false;
    if (body.code === 200 || body.code === -2) return true;
    return /成功|已签到|已签|重复|已领取|已完成|已打卡|明天再来/.test(msg);
  }
  function failText(body, res) {
    if (body) return String(body.message || body.msg || ("code=" + body.code));
    return String(res.error || ("HTTP " + res.status + " 非 JSON 响应"));
  }
  function wait(min, max) { return new Promise(r => setTimeout(r, Math.floor(min + Math.random() * (max - min)))); }
  function markDone(key, today) { $persistentStore.write(today, LAST_KEYS[key]); }
  async function getUid(cookie) {
    let uid = $persistentStore.read(UID_KEY);
    if (uid) return uid;
    const res = await request("GET", "/api/nuser/account/get", cookie);
    const body = parse(res.data);
    if (body && body.code === 200 && body.account && body.account.id) {
      uid = String(body.account.id);
      $persistentStore.write(uid, UID_KEY);
      return uid;
    }
    return null;
  }

  // 作为 HTTP 请求脚本运行时：从网易云 App 请求中更新 Cookie
  if (typeof $request !== "undefined" && $request && $request.headers) {
    const headers = $request.headers || {};
    let cookie = "";
    for (const key in headers) {
      if (/^cookie$/i.test(key)) { cookie = String(headers[key] || ""); break; }
    }
    if (/MUSIC_U=/.test(cookie)) {
      const old = $persistentStore.read(COOKIE_KEY) || "";
      if (old !== cookie) {
        $persistentStore.write(cookie, COOKIE_KEY);
        $persistentStore.write("", UID_KEY);
        console.log("网易云音乐 Cookie 已更新");
      }
    }
    $done({});
    return;
  }

  (async () => {
    const cookie = $persistentStore.read(COOKIE_KEY);
    if (!cookie || !/MUSIC_U=/.test(cookie)) {
      console.log("未找到网易云音乐 Cookie，跳过签到");
      notify("失败", "未找到登录 Cookie，请打开网易云音乐 App 更新");
      $done();
      return;
    }
    const today = localDate();
    const lines = [];
    let failed = false;
    let changed = false;

    // 1. 每日网页端签到
    if ($persistentStore.read(LAST_KEYS.daily) !== today) {
      changed = true;
      const res = await request("GET", "/api/point/dailyTask?type=1", cookie);
      const body = parse(res.data);
      if (body && isDone(body)) {
        markDone("daily", today);
        lines.push("每日签到：成功" + (body.point ? "（+" + body.point + "）" : ""));
      } else {
        failed = true;
        lines.push("每日签到：失败（" + failText(body, res) + "）");
      }
    }

    // 2. 云贝中心签到
    if ($persistentStore.read(LAST_KEYS.yunbei) !== today) {
      changed = true;
      const res = await request("POST", "/api/pointmall/user/sign", cookie, "");
      const body = parse(res.data);
      if (body && isDone(body)) {
        markDone("yunbei", today);
        const d = body.data || {};
        if (d.sign === false) lines.push("云贝签到：今日已签");
        else lines.push("云贝签到：成功" + (typeof d.yunbeiNum === "number" ? "（现有 " + d.yunbeiNum + " 云贝）" : ""));
      } else {
        failed = true;
        lines.push("云贝签到：失败（" + failText(body, res) + "）");
      }
    }

    // 3. VIP 成长值 / 黑胶乐签
    if ($persistentStore.read(LAST_KEYS.vip) !== today) {
      changed = true;
      const signRes = await request("POST", "/api/vip-center-bff/task/sign", cookie, "");
      const signBody = parse(signRes.data);
      if (!signBody || signBody.code !== 200 || fakeMessage(signBody.message || signBody.msg)) {
        failed = true;
        lines.push("VIP成长值：打卡失败（" + failText(signBody, signRes) + "）");
      } else {
        const histRes = await request("POST", "/api/vipnewcenter/app/level/user/checkin/history/detail", cookie, "signDayTime=" + Date.now() + "&type=1");
        const histBody = parse(histRes.data);
        if (!histBody || histBody.code !== 200) {
          failed = true;
          lines.push("VIP成长值：确认失败（" + failText(histBody, histRes) + "）");
        } else {
          const rewardRes = await request("POST", "/api/vipnewcenter/app/level/task/reward/getall", cookie, "");
          const rewardBody = parse(rewardRes.data);
          const rewardOk = !!(rewardBody && (rewardBody.code === 200 || isDone(rewardBody)));
          markDone("vip", today);
          lines.push("VIP成长值：打卡成功" + (rewardOk ? "（奖励已领取）" : "（奖励领取待确认）"));
        }
      }
    }

    // 4. 听歌任务
    if ($persistentStore.read(LAST_KEYS.listen) !== today) {
      changed = true;
      const res = await request("GET", "/api/ad/power/yunbei/distribution/list", cookie);
      const body = parse(res.data);
      if (!body || body.code !== 200 || !body.data) {
        failed = true;
        lines.push("听歌任务：失败（" + failText(body, res) + "）");
      } else {
        const single = body.data.singleAmount || 150;
        let times = body.data.times || 0;
        let gain = 0;
        let err = null;
        if (times >= 10) {
          markDone("listen", today);
          lines.push("听歌任务：今日已完成 10/10");
        } else {
          for (let i = times; i < 10; i++) {
            const rr = await request("POST", "/api/ad/power/yunbei/distribution/create", cookie, "yunbeiAmount=" + encodeURIComponent(single));
            const b = parse(rr.data);
            if (!b || b.code !== 200) { err = failText(b, rr); break; }
            gain += single;
            times++;
            if (times < 10) await wait(1500, 3000);
          }
          if (times >= 10) {
            markDone("listen", today);
            lines.push("听歌任务：成功" + (gain ? "（+" + gain + " 云贝）" : ""));
          } else {
            failed = true;
            lines.push("听歌任务：部分完成 " + times + "/10" + (err ? "（" + err + "）" : ""));
          }
        }
      }
    }

    // 5. 浏览会员中心（分享歌曲任务已移除）
    if ($persistentStore.read(LAST_KEYS.browse) !== today) {
      changed = true;
      const listRes = await request("GET", "/api/usertool/task/list/all", cookie);
      const listBody = parse(listRes.data);
      if (!listBody || listBody.code !== 200 || !Array.isArray(listBody.data)) {
        failed = true;
        lines.push("浏览会员中心：失败（" + failText(listBody, listRes) + "）");
      } else {
        const want = listBody.data.filter(t => t.actionType === 666 && !t.completed);
        if (!want.length) {
          markDone("browse", today);
          lines.push("浏览会员中心：今日已完成");
        } else {
          for (const t of want) {
            await request("POST", "/api/yunbei/click/task", cookie, "taskId=" + t.taskId + "&type=feizhu&subAction=" + encodeURIComponent(t.subAction || "") + "&checkToken=");
          }
          const afterRes = await request("GET", "/api/usertool/task/list/all", cookie);
          const afterBody = parse(afterRes.data);
          const doneIds = new Set(((afterBody && afterBody.data) || []).filter(t => t.completed).map(t => t.taskId));
          const doneAll = want.every(t => doneIds.has(t.taskId));
          if (doneAll) {
            markDone("browse", today);
            const gain = want.reduce((n, t) => n + (t.taskPoint || 0), 0);
            lines.push("浏览会员中心：成功" + (gain ? "（+" + gain + " 云贝）" : ""));
          } else {
            failed = true;
            lines.push("浏览会员中心：未确认完成");
          }
        }
      }
    }

    // 6. 红包雨：每次运行都按当前时段尝试
    const uid = await getUid(cookie);
    if (uid) {
      const infoRes = await request("POST", "/api/ad/listening/coin/center/red/packet/info", cookie, "userId=" + uid);
      const infoBody = parse(infoRes.data);
      if (infoBody && infoBody.code === 200 && infoBody.data) {
        const d = infoBody.data;
        const top = (d.coinRank || []).reduce((a, b) => (b.amount > a.amount ? b : a), { rank: 0, amount: 0 });
        let played = 0;
        let gain = 0;
        let err = null;
        for (let i = 0; i < (d.remainingChance || 0) && d.hasChance && d.currentActivity; i++) {
          const playRes = await request("POST", "/api/ad/listening/coin/center/red/packet/play", cookie, "userId=" + uid + "&activityId=" + d.currentActivity);
          const playBody = parse(playRes.data);
          if (!playBody || playBody.code !== 200 || !playBody.data) {
            if (playBody && playBody.code === 2012) break;
            err = failText(playBody, playRes);
            break;
          }
          await wait(8000, 10000);
          const gainRes = await request("POST", "/api/ad/right/direct/gain/form", cookie, "reqUid=" + encodeURIComponent(playBody.data) + "&userId=" + uid + "&source=93&rightType=6&bizParams=" + encodeURIComponent(JSON.stringify({ rank: top.rank })));
          const gainBody = parse(gainRes.data);
          played++;
          if (gainBody && gainBody.code === 200) gain += top.amount;
          else err = failText(gainBody, gainRes);
        }
        if (played) {
          changed = true;
          lines.push("红包雨：成功 +" + gain + " 云贝（本时段 " + played + " 局）");
          if (err) { failed = true; lines.push("红包雨：部分领取失败（" + err + "）"); }
        } else if (err) {
          changed = true;
          failed = true;
          lines.push("红包雨：失败（" + err + "）");
        }
      }
    }

    // 7. 免费抽奖
    if ($persistentStore.read(LAST_KEYS.games) !== today) {
      changed = true;
      const got = [];
      let gain = 0;
      let err = null;
      let pending = false;
      for (const g of GAMES) {
        const chanceRes = await request("POST", "/api/middle/play/lottery/day/chance/get", cookie, "playId=" + g.id);
        const chanceBody = parse(chanceRes.data);
        if (!chanceBody || chanceBody.code !== 200 || !chanceBody.data) {
          err = failText(chanceBody, chanceRes);
          pending = true;
          break;
        }
        let left = chanceBody.data.remainChance || 0;
        while (left > 0) {
          const drawRes = await request("POST", "/api/middle/play/do/lottery", cookie, "activityId=" + g.id + "&drawCount=1&ext=" + encodeURIComponent(JSON.stringify({ AD_COIN_CENTER_SOURCE: { sourceCode: g.source } })));
          const drawBody = parse(drawRes.data);
          if (!drawBody || drawBody.code !== 200 || !drawBody.data) {
            err = failText(drawBody, drawRes);
            pending = true;
            break;
          }
          const n = (drawBody.data.drawPrizeInfoList || []).reduce((a, x) => a + (x.winCount || 0), 0);
          got.push(g.name + " +" + n);
          gain += n;
          left--;
          if (left > 0) await wait(2000, 4000);
        }
        if (pending) break;
      }
      if (got.length) lines.push("抽奖：" + got.join(" · ") + "（+" + gain + " 云贝）");
      if (pending) {
        failed = true;
        lines.push("抽奖：部分未完成" + (err ? "（" + err + "）" : ""));
      } else {
        markDone("games", today);
        if (!got.length) lines.push("抽奖：今日免费次数已用完");
      }
    }

    // 8. 预约领云贝
    if ($persistentStore.read(LAST_KEYS.reserve) !== today) {
      changed = true;
      let infoRes = await request("POST", "/api/new/yunbei/activity/reserve/info", cookie, "");
      let infoBody = parse(infoRes.data);
      if (!infoBody || infoBody.code !== 200 || !infoBody.data) {
        failed = true;
        lines.push("预约领云贝：失败（" + failText(infoBody, infoRes) + "）");
      } else {
        const parts = [];
        let gain = 0;
        let ok = true;
        if (infoBody.data.type === "PREV_BOOKED_UNCLAIMED") {
          const amount = infoBody.data.currentAmount || 0;
          const rewardRes = await request("POST", "/api/new/yunbei/activity/reserve/reward/receive", cookie, "reqId=" + encodeURIComponent(infoBody.data.reqId || ""));
          const rewardBody = parse(rewardRes.data);
          if (rewardBody && rewardBody.code === 200) { parts.push("领取 +" + amount + " 云贝"); gain += amount; }
          else { ok = false; parts.push("昨日奖励领取失败"); }
          infoRes = await request("POST", "/api/new/yunbei/activity/reserve/info", cookie, "");
          infoBody = parse(infoRes.data);
        }
        if (infoBody && infoBody.data && (infoBody.data.type === "PREV_CLAIMED_NO_BOOKED" || infoBody.data.type === "NO_PREV_NO_BOOK")) {
          const bookRes = await request("POST", "/api/new/yunbei/activity/reserve/booked", cookie, "reqId=" + encodeURIComponent(infoBody.data.reqId || ""));
          const bookBody = parse(bookRes.data);
          if (bookBody && (bookBody.code === 200 || bookBody.code === 2017)) parts.push("已预约明天");
          else { ok = false; parts.push("预约失败（" + failText(bookBody, bookRes) + "）"); }
        } else if (infoBody && infoBody.data && /BOOKED$/.test(infoBody.data.type)) {
          parts.push("明天已预约");
        } else if (infoBody && infoBody.data) {
          parts.push("状态 " + infoBody.data.type);
        }
        if (ok) {
          markDone("reserve", today);
          lines.push("预约领云贝：" + parts.join(" · "));
        } else {
          failed = true;
          lines.push("预约领云贝：" + parts.join(" · "));
        }
      }
    }

    if (!changed && !failed) {
      console.log("无新任务可做");
      $done();
      return;
    }
    console.log(lines.join("\n"));
    notify(failed ? "部分失败" : "全部成功", lines.join("\n"));
    $done();
  })();
})();
