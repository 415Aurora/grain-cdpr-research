# Grain-CDPR 研究档案

[研究总览](https://415aurora.github.io/grain-cdpr-research/) · [实验数据](https://415aurora.github.io/grain-cdpr-research/#experiments) · [版本进展](https://415aurora.github.io/grain-cdpr-research/#progress) · [任务管理](https://415aurora.github.io/grain-cdpr-research/#manage)

本仓库独立托管粮仓绳驱平粮机器人的静态研究网页。研究基线为固定姿态的 XYZ 平移模型。外力取假设值，仿真结果不能直接用于硬件控制。页面不包含仿真内核、原始工程目录或在线求解服务。

## 数据与管理

- 首页按实际采样点绘制四绳作业路径、平台位置和张力，标注的 32× 是回放倍率。四屏视频为历史演示。
- 工作空间按高度、工况组合与张力下限筛选。交集点数和规划扫掠面积是不同指标。轨迹图采用逐点最大绝对绳速。
- 开发版本取自源项目的 pyproject.toml。每组实验标注来源版本和生成时间。最近一次测试单独记录，通过数扣除失败、错误与跳过项。
- 个人清单使用当前站点的浏览器本地存储，支持 JSON 导入和导出。公开协作请使用 [Issues](https://github.com/415Aurora/grain-cdpr-research/issues)。

## 维护

GitHub Pages 从 main 分支的 docs 目录发布。直接打开 docs/index.html 可离线查看。维护需要 Python 3.11 以上版本、Node.js、Git 和独立的本地仿真工程。

本地 Codex 自动化每 30 分钟检查工程变更。仅在有公开内容变化时提交网页并推送到 main。设备离线时不会同步，恢复运行后按上次成功发布的记录检查差异。自动化依赖当前设备的项目目录和 GitHub 登录状态。

```sh
python sync.py scan /path/to/project
python sync.py prepare /path/to/project --title "更新标题" --note "经核实的研究进展"
node check.cjs
node --check docs/app.js
```

手动维护时，先审阅差异再提交并推送指定的网页文件。推送后运行 `python sync.py verify`，脚本将远端 main 和线上网页资源与本地提交逐一比对，成功后才更新本地检查记录。扫描清单只存放在本地 Git 元数据目录。

进展摘要保存在 updates.json。只更新实验数值时可省略标题和摘要。生成器按指定字段提取数据，排除机器名、环境和原始配置。新增实验类型需核实指标与单位后补充展示。自动流程不上传源码、原始日志或新录像。
