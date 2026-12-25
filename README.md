# Loon 网易云音乐每日任务

纯本地运行的 Loon 脚本，不依赖远程脚本。

## 文件

- `netease_music.js`：主脚本（Cookie 更新 + 定时任务）
- `NeteaseMusicCheckin.lpx`：Loon 插件（MITM + 定时任务）

## 安装

1. 将 `netease_music.js` 导入 Loon 作为本地脚本，文件名必须为 `netease_music.js`。
2. 安装 `NeteaseMusicCheckin.lpx`。
3. 在配置 `[Script]` 中添加 Cookie 捕获：

   ```ini
   http-request ^https:\/\/interface3\.music\.163\.com\/(xeapi|eapi)\/ script-path=netease_music.js, requires-body=false, tag=网易云音乐 Cookie 更新
   ```

4. 打开网易云音乐 App，任意页面停留 1 到 2 秒，脚本会自动保存 Cookie。
5. 开启 Loon 脚本与 MITM，并信任 MITM 证书。

## 任务

每日签到、云贝签到、VIP 成长值 / 黑胶乐签、听歌任务、浏览会员中心、红包雨、免费抽奖、预约领云贝。

分享歌曲任务已移除。

## 执行时间

每天 09:05、13:05、17:05、21:05、23:05。

成功的任务当天跳过，失败的会在后续时段重试；红包雨按五个时段尝试；没有新任务时不发送通知。

## 注意

- 接口可能随网易云版本变化，失败时按通知更新 Cookie。
- 脚本不包含 Cookie，Cookie 保存在本机 Loon 持久化存储中。
- 非官方脚本，仅供个人学习与自用。
