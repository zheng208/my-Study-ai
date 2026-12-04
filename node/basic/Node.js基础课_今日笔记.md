# Node.js 基础课 · 今日课堂笔记（整理还原版）

> 本笔记根据 `D:\AI全栈\node\basic` 目录下的教学代码与 `readme.md` 还原整理，帮你补上今天课上的内容。
>
> 目录结构一览：
>
> ```
> basic/
> ├── readme.md      # 概念笔记：后端语言、数据库、Node 简介
> ├── base/
> │   ├── 1.js       # 探索运行环境与全局对象
> │   └── 2.js       # 实战：石头剪刀布小游戏
> └── module/        # 模块化：CommonJS 与 ES Module
>     ├── add.js       # CommonJS 导出示例
>     ├── minus.js     # ES Module 导出示例
>     ├── index.js     # 导入并调用
>     └── package.json # 含 "type": "module"
> ```

---

## 一、开篇：什么样的语言能叫「后端语言」

今天一开始，老师并没有直接讲代码，而是先抛出一个认知问题：

> **什么样的语言可以叫后端语言？**

答案有两个必要条件：

1. **要能跟数据库交互** —— 后端是数据的"管家"，得能读写数据库。
2. **要跟前端交互** —— 后端要能接收前端的请求，并返回数据/页面给前端。

由此引出第二个概念——**数据库**：

- 数据库是**规范化操作数据的工具**（不是随便一个 Excel 就能替代，它有结构、有约束、有查询语言）。
- 数据库是**存储数据的工具**（数据持久化保存，程序重启后还在）。

> 💡 **这一段的用意**：让你先建立"后端是干什么的"这个大图景。前端负责界面和交互，后端负责数据存储 + 业务逻辑 + 给前端提供接口，而连接前后端、连接数据库的这门语言，就是后端语言。JavaScript 本来只是浏览器里的脚本语言，直到 Node.js 出现，才让它"升级"成了能写后端的语言——这正是接下来要讲的内容。

---

## 二、Node.js 是什么

`readme.md` 里记了 Node.js 的三个关键词：

```
# node
- 基于v8引擎
- 事件驱动
- 非阻塞式IO
```

逐个解释：

### 1. 基于 V8 引擎

V8 是 Google Chrome 里的 JavaScript 引擎，负责把 JS 代码编译成机器码执行，速度非常快。Node.js 把 V8 从浏览器里"抠"了出来，让 JS 能脱离浏览器、直接跑在服务器上。

> 一句话：**Node.js = 把 Chrome 的 JS 引擎搬到了服务器端。**

### 2. 事件驱动（event-driven）

Node 靠"事件 + 回调"来组织代码：当一个操作（比如文件读完、网络请求返回）完成时，会触发对应的事件，进而调用你事先注册好的回调函数。

### 3. 非阻塞式 I/O（non-blocking I/O）

这是 Node 的核心思想，也是它适合高并发的关键：

- **I/O** = 输入输出，主要指读写磁盘、访问网络这类"慢"操作。
- **非阻塞** = 做这些慢操作时，程序**不会傻等**，而是先继续干别的事；等操作完成，再通过事件通知你处理结果。

> 🧠 **类比**：去餐厅点餐。
> - 阻塞式：你在柜台一直站着等，厨师做完你才走，期间什么也干不了。
> - 非阻塞式（Node）：你点完餐拿到号牌就去座位坐着，餐厅用"叫号"通知你取餐。等待期间你可以刷手机、聊天——这就是"事件驱动 + 非阻塞"。

> ⚠️ 常见误区：Node 是**单线程**的（主线程只有一个），但它的高效不是靠"多开线程"，而是靠"单线程 + 事件循环 + 非阻塞 I/O"，把等待的时间充分利用起来。

---

## 三、运行环境不同，全局对象也不同（`base/1.js` 上半部分）

`base/1.js` 里有一堆被注释掉的代码，这些其实是老师在课上**现场演示、边讲边试**的痕迹。我们还原一下当时在讲什么。

### 1. 先复习了一下 JS 基础语法（都注释掉了）

```js
// let a = 10;

// function add(a, b) {
//   return a + b;
// }

// const foo = () => {}
```

这是简单带过的：`let` 声明变量、普通函数、箭头函数。属于热身，不是重点。

### 2. 对比浏览器和 Node 的全局对象

```js
// console.log(setTimeout);
// console.log(setInterval);
// console.log(requestAnimationFrame);
```

老师在这里想说明一个关键点：**不同的运行环境，提供的"全局对象"不一样。**

| 全局对象/函数 | 浏览器里 | Node 里 | 说明 |
|---|---|---|---|
| `setTimeout` | ✅ 有 | ✅ 有 | 两个环境都有，都是定时器 |
| `setInterval` | ✅ 有 | ✅ 有 | 两个环境都有，都是循环定时器 |
| `requestAnimationFrame` | ✅ 有 | ❌ **没有** | 浏览器专有（做动画帧），Node 里会报 `ReferenceError: requestAnimationFrame is not defined` |

> 💡 这一行的用意：用 `requestAnimationFrame` 这个"浏览器专属、Node 没有"的东西做反例，让你直观感受到——**写 JS 时一定要清楚自己跑在哪个环境**。前端和后端能用的 API 并不完全一样。

### 3. `this` 的指向

```js
// console.log(this);
```

在 Node 里，**模块顶层的 `this` 指向 `module.exports`（默认是一个空对象 `{}`）**，而不是：

- 浏览器里的 `window`；
- 也不是 Node 的全局对象 `global`。

> 这是 Node 和浏览器又一个明显区别，课上通过 `console.log(this)` 实测给你看。

---

## 四、Node 独有的全局变量 + `process` 对象（`base/1.js` 下半部分）

### 1. `__dirname` 和 `__filename`

```js
// console.log(__dirname);
// console.log(__filename);
```

这两个是 Node 特有的全局变量，浏览器里没有：

| 变量 | 含义 |
|---|---|
| `__dirname` | **当前文件所在目录**的绝对路径 |
| `__filename` | **当前文件**的绝对路径（含文件名） |

> 例：如果 `1.js` 在 `D:\AI全栈\node\basic\base\` 下，那么
> - `__dirname` → `D:\AI全栈\node\basic\base`
> - `__filename` → `D:\AI全栈\node\basic\base\1.js`

它们非常常用：读取文件、拼接路径时都要靠 `__dirname` 来定位。

### 2. `process.argv` —— 命令行参数（今天唯一的"活代码"）

`base/1.js` 最后只留了一行没注释的：

```js
console.log(process.argv);
```

`process` 是 Node 的**进程对象**，它承载了当前这个 Node 进程的各种信息。其中 `process.argv` 是一个数组，存放**命令行参数**：

```js
// 假设在终端执行：  node 1.js hello world
// process.argv 的值为：
// [
//   'C:\\Program Files\\nodejs\\node.exe',  // argv[0]：node 可执行文件的路径
//   'D:\\...\\base\\1.js',                  // argv[1]：当前脚本的路径
//   'hello',                                // argv[2]：第一个自定义参数
//   'world'                                 // argv[3]：第二个自定义参数
// ]
```

规律记住即可：

- `process.argv[0]` → node 程序本身
- `process.argv[1]` → 当前运行的脚本文件
- `process.argv[2]` 往后 → 你自己传进去的参数

> 这行代码是今天的**重点**，因为下一个练习（石头剪刀布）就要用它来接收"用户从命令行输入的参数"。

---

## 五、实战：石头剪刀布小游戏（`base/2.js` 逐行讲解）

这是今天把前面所有知识点串起来的完整练习。先看完整代码：

```js
// 用户输入
const playerAction = process.argv[process.argv.length - 1]
// 电脑的输入
const arr = ['rock', 'scissor', 'paper']
const computerAction = arr[Math.floor(Math.random() * 3)]

if (playerAction === computerAction) {
  console.log('平局')
} else if (
  (playerAction === 'rock' && computerAction === 'scissor') ||
  (playerAction === 'scissor' && computerAction === 'paper') ||
  (playerAction === 'paper' && computerAction === 'rock')
) {
  console.log('你赢了');
} else {
  console.log('你输了');
}
```

### 逐行拆解

#### 第 1 步：拿到用户的出拳

```js
const playerAction = process.argv[process.argv.length - 1]
```

- `process.argv` 是参数数组，`process.argv.length - 1` 就是**最后一个元素的下标**。
- 为什么取最后一个？因为这样不管你在命令行怎么敲，**最后一个参数一定是你出的拳**。
- 运行方式：

```bash
node 2.js rock      # 你出石头
node 2.js scissor   # 你出剪刀
node 2.js paper     # 你出布
```

#### 第 2 步：电脑随机出拳

```js
const arr = ['rock', 'scissor', 'paper']
const computerAction = arr[Math.floor(Math.random() * 3)]
```

拆开看：

- `Math.random()` 生成 `[0, 1)` 之间的随机小数（含 0，不含 1）。
- `Math.random() * 3` → 变成 `[0, 3)` 之间的小数。
- `Math.floor(...)` 向下取整 → 结果只会是 `0`、`1`、`2` 三个整数之一。
- `arr[0|1|2]` → 对应 `'rock'` / `'scissor'` / `'paper'`。

> 这就是"从数组里随机取一个元素"的经典写法，务必记牢。

#### 第 3 步：判断胜负

```js
if (playerAction === computerAction) {
  console.log('平局')
}
```

- 先判断最简单的情况：双方出的一样 → 平局。

```js
} else if (
  (playerAction === 'rock' && computerAction === 'scissor') ||
  (playerAction === 'scissor' && computerAction === 'paper') ||
  (playerAction === 'paper' && computerAction === 'rock')
) {
  console.log('你赢了');
}
```

- 列出**玩家赢的三种情况**（石头赢剪刀、剪刀赢布、布赢石头），用 `&&`（且）和 `||`（或）组合。

```js
} else {
  console.log('你输了');
}
```

- 剩下的情况就是"玩家输"。

> 🧠 **编程思想**：这个判断结构体现了一个很常用的思路——**先判断最简单/最明确的情况（平局），再列举若干明确的胜利条件，其余情况统统交给 else 兜底**。以后写判断逻辑都可以套这个模板。

### 这个练习串起了今天哪些知识点

| 知识点 | 在游戏里的体现 |
|---|---|
| `process.argv` | 接收用户输入 |
| 数组 + `Math.random` + `Math.floor` | 电脑随机出拳 |
| `if / else if / else` | 判断胜负 |
| `&&` / `\|\|` 逻辑运算 | 组合多个胜负条件 |
| `console.log` | 输出结果 |

---

## 六、模块化 `module`：CommonJS 与 ES Module

这一课讲 **Node.js 的模块化**——把代码拆成一个个独立文件，需要时再互相引用。核心是两套规范：**CommonJS（老牌）** 和 **ES Module（新标准，简称 ESM）**。

### 6.1 为什么要模块化

- 一个文件只做一件事，职责清晰；
- 代码可以复用（同一个函数在多个地方用）；
- 方便维护和多人协作（改一个模块不影响其他）。

### 6.2 两种规范对比

| | CommonJS（CJS） | ES Module（ESM） |
|---|---|---|
| 出现时间 | Node 诞生时就自带 | 后来才支持，现代统一标准 |
| 导出 | `module.exports = ...` | `export` / `export default` |
| 导入 | `require('...')` | `import ... from '...'` |
| 浏览器原生支持 | ❌（需打包工具） | ✅ |
| 加载方式 | 运行时动态加载 | 编译期静态分析 |

### 6.3 CommonJS 写法（`add.js` + `index.js` 里被注释的部分）

`add.js` 用的是 CommonJS：

```js
function add(a, b) {
  return a + b
}

module.exports = {
  add   // add: add 的简写
}
```

- `module.exports` 是 Node 每个文件自带的一个**导出对象**，把想给别人用的东西挂上去即可。
- `{ add }` 是 ES6 的**对象属性简写**，等价于 `{ add: add }`。

`index.js` 里原本是这样引入的（现在被注释掉了）：

```js
// const {add} = require('./add.js')   // {add: add}
// console.log(add(2, 3));             // 5
```

- `require('./add.js')` 会返回 `add.js` 导出的对象 `{ add }`。
- `const { add } = ...` 是**解构赋值**，把对象里的 `add` 属性取出来赋给同名变量。
- `./` 表示当前目录，所以 `./add.js` 指同目录下的 add.js（相对路径，`./` 不能省略）。

### 6.4 ES Module 写法（`minus.js` + `index.js` 里实际生效的部分）

`minus.js` 用的是 ES Module 的**具名导出**：

```js
export function formateDate(date) {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function minus(a, b) {
  return a - b;
}

// export default minus
```

`index.js` 里实际生效的是**具名导入**：

```js
import {formateDate, minus} from './minus.js'

console.log(formateDate(new Date()));
console.log(minus(5, 1));
```

要点：

1. **具名导出 / 具名导入**：`export function 名字` 导出，`import { 名字 } from ...` 导入，两边名字要一致。
2. **默认导出 / 默认导入**（`minus.js` 里被注释的 `// export default minus`，以及 `index.js` 里被注释的 `// import minus from './minus.js'`）：一个模块只能有一个默认导出，导入时**不加花括号**：
   ```js
   import minus from './minus.js'
   ```

> 🧠 记忆口诀：**具名导出用花括号 `{ }`，默认导出不用花括号。**

### 6.5 关键开关：`package.json` 里的 `"type": "module"`

`package.json` 里有一行很关键：

```json
{
  "name": "hello",
  "version": "1.0.0",
  "main": "index.js",
  "type": "module",
  "scripts": {
    "test": "echo \"Error: no test specified\" && exit 1"
  },
  "license": "ISC"
}
```

- Node **默认**把 `.js` 文件当作 **CommonJS** 处理，此时写 `import/export` 会报错。
- 加上 `"type": "module"` 后，Node 把 `.js` 当作 **ES Module** 处理，才能用 `import/export`。
- 这正是 `index.js` 里 CommonJS 的 `require` 那几行被注释掉的原因：切到 ESM 后 `require` 就失效了，最终留下的是能正常跑的 `import` 写法。

> ⚠️ 注意：两套写法**不能在同一环境里随意混用**。
> - `"type": "module"` 下，`add.js` 的 `module.exports` 若直接按 ESM 运行会报 `module is not defined`；
> - 反过来，默认 CommonJS 下，`minus.js` 的 `export` 会报错。
>
> 老师课上的做法是：**先用 CommonJS 演示一遍（add.js），再切到 ES Module 演示（minus.js）**，通过 `"type": "module"` 完成切换。所以你现在看到的是"两套代码并存、但只有 ESM 是当前生效状态"。

### 6.6 附带收获：格式化日期函数 `formateDate`

```js
const month = (date.getMonth() + 1).toString().padStart(2, '0');
const day = date.getDate().toString().padStart(2, '0');
return `${year}-${month}-${day}`;
```

这里藏了几个小知识点：

- `getFullYear()` / `getMonth()` / `getDate()` 是 `Date` 对象取年/月/日的方法；
- **`getMonth()` 从 0 开始**（1 月是 0），所以显示月份要 `+1`；
- `padStart(2, '0')`：把字符串**左侧补 0 到 2 位**（`3` → `'03'`，`11` → `'11'`）；
- 反引号 `` `${year}-${month}-${day}` `` 是**模板字符串**，可直接内嵌变量拼接。

最终 `formateDate(new Date())` 会输出类似 `2026-12-04` 的日期字符串。

---

## 七、总结

今天一共两大块内容：**Node.js 基础认知 + 运行环境** 和 **模块化**。

**第一课 · 入门与运行环境**

1. **后端语言**的两个特征：能连数据库、能跟前端交互。
2. **数据库**是规范化操作、存储数据的工具。
3. **Node.js** = 基于 V8 引擎 + 事件驱动 + 非阻塞 I/O。
4. **运行环境差异**：浏览器和 Node 的全局对象不同（`requestAnimationFrame` 只有浏览器有；`this` 在 Node 模块顶层指向 `module.exports`）。
5. **Node 专属全局变量**：`__dirname`、`__filename`。
6. **`process.argv`**：读取命令行参数，用于接收用户输入。
7. **综合练习**：用 `process.argv` + 随机数 + 条件判断，实现命令行版石头剪刀布。

**第二课 · 模块化**

8. **CommonJS**：`module.exports` 导出、`require` 导入，配合对象简写 `{ add }` 与解构 `const { add } = ...`。
9. **ES Module**：`export` 具名导出、`import { }` 具名导入、`export default` 默认导出。
10. **`package.json` 的 `"type": "module"`**：决定 `.js` 按 CommonJS 还是 ES Module 解析。
11. **附带知识点**：`Date` 的 `getFullYear/getMonth/getDate`、`getMonth()+1`、`padStart(2,'0')` 补零、模板字符串。

## 课后建议练习

1. 把 `base/1.js` 里注释掉的每行都**逐个取消注释、运行一遍**，亲眼看看输出（尤其是 `requestAnimationFrame` 会报什么错、`this` 打印出来是什么）。
2. 运行 `node 2.js rock`、`node 2.js paper` 多玩几次石头剪刀布。
3. 给石头剪刀布游戏加一个**输入校验**：如果用户输入的既不是 rock/scissor/paper，就提示"请输入 rock、scissor 或 paper"。
4. 尝试把游戏改成**三局两胜**（循环 + 计数）。
5. 进入 `module` 目录，运行 `node index.js`，确认能输出日期和 `4`（`5 - 1`）。
6. 把 `index.js` 里被注释的 `require` 那两行取消注释试试——观察在 `"type": "module"` 下它会报什么错（体会两套规范不能混用）。
7. 试着在 `add.js` 里再加一个 `multiply` 乘法函数并导出，然后在 `index.js` 里用 ESM 或 CJS 的方式调用它。
