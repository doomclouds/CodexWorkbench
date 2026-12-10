const fieldColumns = ["字段号", "字段名", "类型", "填写方", "说明"];

function fieldRows(fields) {
  return fields.map((field, index) => [String(index + 1).padStart(2, "0"), ...field]);
}

function sheet(name, columnNames, values) {
  return { name, columnNames, rows: values.map((row) => ({ values: row })) };
}

export const protocolHandbook = [
  sheet(
    "协议框架",
    ["环节", "协议约定", "联调时怎么核对"],
    [
      [
        "手册范围",
        "环境采集器与主机之间的请求和回执。以下数值为联调示例。",
        "先看本页，再按字段号和指令名查另外三张表。",
      ],
      [
        "请求与响应",
        "主机发起请求；设备返回自己的地址、运行状态和校验值。",
        "在「用例字段」按填写方筛选设备端，可看到三个回填字段。",
      ],
      [
        "字段编号",
        "字段号是手册中的固定位置。例如 07 始终表示状态码。",
        "筛选后照字段号查找，列表排序不改变该编号。",
      ],
      [
        "报文结构",
        "一帧由固定头部、指令码、可变载荷和校验值组成。",
        "先核对帧长，再按指令解释载荷。",
      ],
      [
        "数值与文本",
        "多字节整数按小端序传输。设备标识和指令请求值按文本记录。",
        "保留请求值 0005 的前导零，勿将标识转成数值。",
      ],
      [
        "接收检查",
        "按设备地址、指令、序列号匹配同一轮请求和回执。",
        "不匹配的响应单独记录，保留原始帧供复核。",
      ],
      [
        "联调顺序",
        "先查询设备信息，再读取样本，然后调整采样参数并回读。",
        "到「指令应用」逐条检查请求值和响应回填。",
      ],
      [
        "待确认项",
        "「指令应用」末列记录尚需双方确认的行为。",
        "确认后填写结论，导出同一保存版本给对方。",
      ],
    ],
  ),
  sheet(
    "用例字段",
    fieldColumns,
    fieldRows([
      ["协议版本", "uint8", "主机端", "填写双方约定的协议主版本。"],
      ["请求序号", "uint16", "主机端", "在同一设备上区分连续发出的两次请求。"],
      ["设备地址", "uint8", "设备端", "响应设备的地址"],
      ["采集通道", "uint8", "主机端", "指定需要读取的传感通道。"],
      ["采样周期", "uint16", "主机端", "相邻两次采样之间的秒数。"],
      ["批次容量", "uint16", "主机端", "每批最多接收的样本数。"],
      ["状态码", "uint8", "设备端", "返回当前运行状态"],
      ["起始样本", "uint32", "主机端", "指定查询窗口的第一条样本序号。"],
      ["结束样本", "uint32", "主机端", "指定查询窗口的最后一条样本序号。"],
      ["温度单位", "enum", "主机端", "请求以摄氏度或华氏度表示温度。"],
      ["时间基准", "enum", "主机端", "约定样本时间使用 UTC 或本地偏移。"],
      ["校验值", "uint16", "设备端", "响应报文校验值"],
      ["会话标识", "text", "主机端", "将一组联调请求归入同一个会话。"],
      ["量程档位", "uint8", "主机端", "选择当前通道使用的测量范围。"],
      ["读取方式", "enum", "主机端", "选择即时读取或返回上次完成的采样。"],
      ["等待上限", "uint16", "主机端", "主机等待这一轮响应的毫秒数。"],
      ["重试次数", "uint8", "主机端", "记录本轮请求已重发的次数。"],
      ["采样窗口", "uint16", "主机端", "一次统计使用的连续采样秒数。"],
      ["记录间隔", "uint16", "主机端", "写入归档记录的时间间隔。"],
      ["显示精度", "uint8", "主机端", "指定读数保留的小数位数。"],
      ["温度上限", "int16", "主机端", "记录本次联调使用的上限阈值。"],
      ["温度下限", "int16", "主机端", "记录本次联调使用的下限阈值。"],
      ["测点名称", "text", "主机端", "供操作人员辨认安装位置。"],
      ["设备标识", "text", "主机端", "按原文填写，例如 00123456789012345678。"],
      ["记录备注", "text", "主机端", "补充本次读数所处的现场条件。"],
    ]),
  ),
  sheet(
    "指令字段",
    fieldColumns,
    fieldRows([
      ["帧起始", "uint8", "主机端", "标示一条指令帧的开始。"],
      ["目标地址", "uint8", "主机端", "填写接收指令的设备地址。"],
      ["序列号", "uint16", "主机端", "逐次分配，用于匹配后续回执。"],
      ["指令码", "uint16", "主机端", "取值见「指令应用」工作表。"],
      ["载荷长度", "uint16", "主机端", "表示参数区占用的字节数。"],
      ["通道号", "uint8", "主机端", "仅在指令需要指定测点时填写。"],
      ["参数值", "bytes", "主机端", "按所选指令的编码规则组织。"],
      ["执行结果", "uint8", "设备端", "返回完成、参数无效或暂时忙。"],
      ["回填参数", "bytes", "设备端", "返回实际生效的参数或本次读数。"],
      ["校验字段", "uint16", "设备端", "接收方核对回执帧是否完整。"],
    ]),
  ),
  sheet(
    "指令应用",
    ["指令", "请求值", "响应回填", "待确认项"],
    [
      ["读取实时样本", "0001", "通道号、读数及采样时间", "确认等待上限"],
      ["设置采样周期", "0002", "实际生效的周期（秒）", "确认最短允许周期"],
      ["读取历史记录", "0003", "本批样本及最后样本序号", "确认空批次返回形式"],
      ["校准设备时间", "0004", "校准后的时钟值", "确认时区处理"],
      ["查询设备信息", "0005", "0x05", "待联调"],
    ],
  ),
];

function toTable({ name, columnNames, rows }, index) {
  return `<section data-sheet="${index}" ${index ? "hidden" : ""}>
  <h2>${name}</h2>
  <div class="table-wrap"><table><thead><tr>${columnNames.map((title) => `<th>${title}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(({ values }) => toRow(values)).join("")}</tbody></table></div>
</section>`;
}

function toRow(values) {
  return `<tr data-owner="${values[3] ?? ""}">${values.map((value) => `<td>${value}</td>`).join("")}</tr>`;
}

export function handbookHtml(title, assetUrl) {
  const image = assetUrl
    ? `<img src="${assetUrl}" width="20" height="30" alt="本地协议示例图">`
    : "";

  return `<!doctype html>
<meta charset="utf-8">
<title>${title}</title>
<style>
  html { background: #edf1f2; }
  body { box-sizing: border-box; max-width: 1100px; min-height: 100vh; margin: 0 auto; padding: clamp(20px, 4vw, 56px); color: #243c44; background: #fff; font: 15px/1.55 system-ui, sans-serif; }
  h1 { font-size: clamp(24px, 3vw, 36px); margin: 0; } h2 { margin: 32px 0 12px; font-size: 20px; }
  header { border-bottom: 2px solid #28716a; padding-bottom: 14px; } nav { margin: 20px 0; }
  label { margin-right: 12px; } .table-wrap { overflow: auto; }
  header, nav { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  button, input, select { border: 1px solid #bccdcc; border-radius: 5px; padding: 6px 10px; background: #fff; color: inherit; font: inherit; }
  button { cursor: pointer; } button[aria-pressed="true"] { background: #245851; color: #fff; border-color: #245851; }
  th, td { text-align: start; vertical-align: top; padding: 9px 12px; border-bottom: 1px solid #dce5e5; }
  th { background: #234950; color: #fff; white-space: nowrap; } tbody tr:nth-child(even) { background: #f3f7f6; }
  td:first-child { color: #215c55; font-weight: 600; white-space: nowrap; }
  table { width: 100%; border-collapse: collapse; background: #fff; }
</style>
<header><h1>${title}</h1>${image}</header>
<nav aria-label="工作表">
  ${protocolHandbook.map(({ name }, index) => `<button data-tab="${index}" aria-pressed="${index === 0}">${name}</button>`).join("")}
</nav>
<p><label>搜索字段 <input type="search"></label>
<label>填写方 <select><option value="">全部</option><option>设备端</option><option>主机端</option></select></label></p>
${protocolHandbook.map(toTable).join("\n")}
<script>
  const search = document.querySelector("input");
  const owner = document.querySelector("select");
  function filter() {
    for (const row of document.querySelectorAll("tbody tr")) {
      row.hidden = !row.textContent.includes(search.value) ||
        Boolean(owner.value && row.dataset.owner !== owner.value);
    }
  }
  for (const tab of document.querySelectorAll("[data-tab]")) {
    tab.addEventListener("click", () => {
      for (const other of document.querySelectorAll("[data-tab]")) other.setAttribute("aria-pressed", String(other === tab));
      for (const sheet of document.querySelectorAll("[data-sheet]")) {
        sheet.hidden = sheet.dataset.sheet !== tab.dataset.tab;
      }
    });
  }
  search.addEventListener("input", filter);
  owner.addEventListener("change", filter);
</script>`;
}
