# 半场篮球训练库

按技能浏览篮球训练，查看动作步骤和视频，并在当前浏览器记录完成进度。网站在构建时生成目录、分类和动作详情页，每个详情可直接打开。

## 运行

```sh
npm run build
npm run preview
```

预览地址为 `http://127.0.0.1:4173`，静态发布目录为 `dist/`。

## 补充动作与视频

在 [content/drills.mjs](content/drills.mjs) 中通过稳定 ID 补充动作。已有占位使用例如 `handling-1`，新增动作还需要 `categoryId` 和该分类下的 `group`。可填写 `title`、`slug`、`equipment`、`level`、`steps`、`tips` 及 `video`。步骤和提示均为字符串数组。替换占位时沿用 ID 可保留完成记录。

投篮专项分类采用《投篮专项训练动作库 V2.2》，索引位于 [content/shooting.mjs](content/shooting.mjs)。补充教学步骤或视频时，在 `records` 中使用对应稳定 ID，例如 `shooting-01-01`、`shooting-s01` 或 `shooting-t01`。设备和节奏按原词匹配，教练端的 1／2／3 级对应基础／进阶／动态。

| 媒体来源 | `video` 字段 |
| --- | --- |
| B 站 | `{ provider: 'bilibili', id: '视频BV号' }` |
| YouTube | `{ provider: 'youtube', id: '视频ID' }` |
| 自管 MP4 | `{ provider: 'mp4', src: 'https://媒体域名/视频.mp4' }` |

视频默认采用 9:16 播放区域。横屏素材可加 `orientation: 'landscape'`。用本机文件试播时运行 `npm run preview -- "<本地MP4路径>"`，再打开输出的本地试播地址。服务只监听本机，生成的发布文件不包含试播页或样片。

## 发布

正式站点是 [crazydrunker-halfcourt.pages.dev](https://crazydrunker-halfcourt.pages.dev/)，使用 Cloudflare Pages Direct Upload。以 GitHub 的 `main` 为发布源，运行 `npm run build` 后将 `dist/` 上传至 `crazydrunker-halfcourt` 项目的生产分支，并关联对应的提交。仓库推送后还需完成这一步。

公开的教学视频可使用 B 站、YouTube 或独立媒体域名。

<!--
**crazydrunker/crazydrunker** is a ✨ _special_ ✨ repository because its `README.md` (this file) appears on your GitHub profile.

Here are some ideas to get you started:

- 🔭 I’m currently working on ...
- 🌱 I’m currently learning ...
- 👯 I’m looking to collaborate on ...
- 🤔 I’m looking for help with ...
- 💬 Ask me about ...
- 📫 How to reach me: ...
- 😄 Pronouns: ...
- ⚡ Fun fact: ...
-->
