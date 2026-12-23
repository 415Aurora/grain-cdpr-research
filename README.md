# Grain-CDPR 研究档案

[研究总览](https://415aurora.github.io/grain-cdpr-research/) · [实验数据](https://415aurora.github.io/grain-cdpr-research/#experiments) · [版本进展](https://415aurora.github.io/grain-cdpr-research/#progress) · [任务管理](https://415aurora.github.io/grain-cdpr-research/#manage)

本仓库独立托管粮仓绳驱平粮机器人的静态研究网页。研究基线为固定姿态的 XYZ 平移模型。外力取假设值，仿真结果不能直接用于硬件控制。页面不包含仿真内核、原始工程目录或在线求解服务。

## 数据与管理

- 首页按实际采样点绘制四绳作业路径、平台位置和张力，标注的 32× 是回放倍率。四屏视频为历史演示。
- 工作空间按高度、工况组合与张力下限筛选。交集点数和规划扫掠面积是不同指标。轨迹图采用逐点最大绝对绳速。
- 开发版本取自源项目的 pyproject.toml。实验和测试统计来自同一份发布包，快照版本单独标注。测试通过数扣除失败、错误与跳过项。
- 个人清单使用当前站点的浏览器本地存储，支持 JSON 导入和导出。公开协作请使用 [Issues](https://github.com/415Aurora/grain-cdpr-research/issues)。

## 维护

GitHub Pages 从 main 分支的 docs 目录发布。直接打开 docs/index.html 可离线查看。使用 Python 3.11 以上版本和独立的本地仿真工程更新数据，无需安装额外依赖。以已审阅的版本包为例，路径由维护者按本地情况传入。

```sh
python build.py /path/to/project --release /path/to/Grain-CDPR-v0.5.0.dev5.zip
node check.cjs
```

省略 `--release` 时从工程的 outputs 读取结果，请先确认各实验与测试文件属于同一轮运行。传入 `--video` 会替换演示录像，仅使用已检查过的公开素材。脚本按白名单读取实验数值与分类，并丢弃机器名、环境和原始配置。若工况、布置、模型假设或版本发生变化，请同步复核 docs/app.js 中的研究说明与版本记录。确认差异并推送 main 后，Pages 自动更新。运行本地仿真不会自动发布资料。
