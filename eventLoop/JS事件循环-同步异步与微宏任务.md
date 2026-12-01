# 一篇讲透 JS 事件循环：为什么 Promise 总比 setTimeout 先执行

> 文中代码都可以直接运行，输出就是真实结果。第四节是重点，配了一张机制图。

## 先看一个输出顺序

```js
console.log('script start')

setTimeout(() => console.log('setTimeout'), 0)

Promise.resolve().then(() => console.log('promise'))

console.log('script end')
```

`setTimeout` 写的是 0 毫秒，但输出是：

```
script start
script end
promise
setTimeout
```

`promise` 排在 `setTimeout` 前面。为什么 0 毫秒的定时器反而最后才跑？

答案就是**事件循环**——JS 处理异步任务的一套固定顺序。搞懂它，这类输出题就能手算，不用猜。

---

## 一、进程与线程：JS 为什么是单线程

先分清两个概念：

- **进程**：操作系统分配资源的基本单位（比如打开一个浏览器就是一个进程）；
- **线程**：进程内部真正干活的执行单元，一个进程可以包含多个线程。

JS 语言本身是**单线程**的：同一时刻只能执行一个任务。

为什么单线程还要设计成异步？因为浏览器里有大量耗时操作——网络请求、定时器、读文件。如果主线程停下来傻等，页面就卡死了。于是 JS 把这些耗时任务**交给浏览器/系统去做**，自己继续跑后面的代码，等任务有了结果再回来处理。

这就是"单线程 + 异步"：**不是同时做多件事，而是"不等待，回头再处理"。**

---

## 二、同步任务和异步任务

```js
// 同步：立刻执行，会阻塞后面的代码
console.log(1)
console.log(2)

// 异步：先登记，稍后执行，不阻塞
setTimeout(() => console.log(3), 0)
console.log(4)
```

输出：

```
1
2
4
3
```

看一个更直观的例子：

```js
let a = 1

setTimeout(() => {
  a = 2
}, 3000)

console.log(a)   // 1
```

`setTimeout` 里的 `a = 2` 要 3 秒后才执行，所以此刻打印的 `a` 还是 1。这就是"同步先执行，异步后执行"。

---

## 三、宏任务和微任务

异步任务又分两种，这是理解事件循环的关键：

### 3.1 宏任务（MacroTask）

"大任务"，一个接一个地执行：

- 整段 `<script>` 代码（第一次执行的同步代码本身就是一个宏任务）
- `setTimeout` / `setInterval`
- `fetch` / 网络请求 / I/O
- 用户交互事件（点击、输入等）

### 3.2 微任务（MicroTask）

"小任务"，在宏任务之间插队、并且**一次清空**：

- `Promise.then` / `.catch` / `.finally`
- `MutationObserver`
- Node 里的 `process.nextTick`

> 注意两个容易混的点：**UI 渲染不是宏任务**，它是事件循环里单独的一步；**"事件循环"本身也不是宏任务**，它是这套流程的总称。

---

## 四、事件循环机制（重点）

把上面的概念串起来，就是事件循环。一轮循环分四步：

1. **执行同步代码**（当前宏任务）。执行中遇到微任务就放进微任务队列，遇到宏任务就放进宏任务队列；
2. **清空微任务队列**。注意是"清空"——执行中又新产生的微任务，也会继续执行，直到队列彻底空了为止；
3. **渲染页面**（浏览器）。微任务清空后、下一个宏任务开始前，浏览器会根据需要渲染一次；
4. **取一个宏任务**执行，进入下一轮循环。

![事件循环机制](eventloop-cycle.png)

两个最重要的结论：

- **微任务一次清空，宏任务一次只取一个**；
- **每个宏任务之后，都要先清空微任务，才轮到下一个宏任务**。

所以 `Promise.then`（微任务）永远排在 `setTimeout`（宏任务）前面——哪怕 `setTimeout` 写的是 0。

回到开头那道题：同步代码先跑（`script start`、`script end`），接着清微任务（`promise`），最后才取宏任务（`setTimeout`）。

---

## 五、三个例子，逐行拆

### 5.1 例一

```js
console.log(1)
new Promise((resolve, reject) => {
  console.log(2)
  resolve()
}).then(() => {
  console.log(3)
  setTimeout(() => {
    console.log(4)
  }, 0)
})
setTimeout(() => {
  console.log(5)
}, 0)
console.log(6)
```

输出：

```
1
2
6
3
5
4
```

逐轮拆：

| 轮次 | 动作 | 输出 |
| --- | --- | --- |
| 同步 | `console.log(1)` | 1 |
| 同步 | Promise 的 executor 立刻执行，打印 2，`resolve` | 2 |
| 同步 | `console.log(6)` | 6 |
| — | 此时微任务队列 `[打印3]`，宏任务队列 `[打印5]` | |
| 微任务 | 打印 3，并把 `setTimeout(4)` 加入宏任务队列 | 3 |
| — | 宏任务队列现在变成 `[打印5, 打印4]` | |
| 宏任务 | 取第一个，打印 5 | 5 |
| 宏任务 | 取第二个，打印 4 | 4 |

关键点：`打印3` 是微任务，它里面又塞了一个宏任务 `打印4`，于是 `打印4` 排到了原来 `打印5` 的**后面**。

### 5.2 例二

```js
console.log(1)
setTimeout(() => {
  console.log(2)
  new Promise((resolve, reject) => {
    console.log(3)
    resolve()
  }).then(() => {
    console.log(4)
    setTimeout(() => {
      console.log(5)
    }, 0)
  }).then(() => {
    console.log(6)
  })
}, 0)
console.log(7)
```

输出：

```
1
7
2
3
4
6
5
```

拆：

1. 同步：`1`、`7`；
2. 宏任务队列里只有那个 `setTimeout`，取出来执行：打印 `2`；
3. 里面 `new Promise` 的 executor 同步执行，打印 `3`，`resolve`；
4. 于是两个 `then`（打印 4 和打印 6）进微任务队列；
5. 当前宏任务执行完，清空微任务：打印 `4`（它又往宏任务队列塞了 `setTimeout(5)`）、打印 `6`；
6. 最后取宏任务，打印 `5`。

这题的关键：**`setTimeout` 的回调本身是宏任务，但它内部产生的 `then` 是微任务，要在下一个宏任务之前先清掉。**

### 5.3 例三（含 async/await）

```js
console.log('script start')
async function async1() {
  await async2()
  console.log('async1 end')
}
async function async2() {
  console.log('async2 end')
}
async1()
setTimeout(() => {
  console.log('setTimeout end')
}, 0)
new Promise((resolve, reject) => {
  console.log('Promise')
  resolve()
})
  .then(() => {
    console.log('then1')
  })
  .then(() => {
    console.log('then2')
  })
console.log('script end')
```

输出：

```
script start
async2 end
Promise
script end
async1 end
then1
then2
setTimeout end
```

关键在 `await`。先记住一件事：

> **`await X` 会把"它后面的代码"包装成一个微任务**，等 X 完成后再执行。`async` 只是让函数返回一个 Promise。

所以 `async1()` 的执行过程是：

1. 进入 `async1`，执行 `await async2()`；
2. `async2()` 立即同步执行，打印 `async2 end`；
3. `await` 把 `console.log('async1 end')` 包装成微任务，`async1` 暂停；
4. 继续往下同步执行：打印 `Promise`、注册两个 `then`、打印 `script end`；
5. 同步结束，清微任务：`async1 end`、`then1`、`then2`；
6. 最后取宏任务：`setTimeout end`。

> `await` 后面不一定是 Promise，可以是任意值（普通值会被自动包装）；`await` 也不是"把异步变成同步"，而是"把后面的代码推迟成微任务"。这两个说法经常被误传。

---

## 六、一道 Node 的加强题

在 Node 里，`process.nextTick` 也属于微任务，而且优先级比 `Promise.then` 还高：

```js
console.log('1')
setTimeout(() => console.log('timeout'), 0)
Promise.resolve().then(() => console.log('promise'))
process.nextTick(() => console.log('nextTick'))
console.log('4')
```

输出：

```
1
4
nextTick
promise
timeout
```

顺序：同步 `1 4` → 微任务里 `nextTick` 先于 `promise` → 宏任务 `timeout`。

> 这是 Node 特有的，浏览器里没有 `process.nextTick`。写浏览器代码时不必管它，知道"微任务里也有优先级"即可。

---

## 七、6 道自测题

**1. 下面的输出顺序？**

```js
console.log('A')
setTimeout(() => console.log('B'), 0)
console.log('C')
```

> `A C B`。同步先，宏任务后。

**2. 下面呢？**

```js
console.log('A')
Promise.resolve().then(() => console.log('B'))
console.log('C')
```

> `A C B`。同步先，微任务次之。

**3. `setTimeout(0)` 和 `Promise.then` 谁先？**

> `Promise.then` 先。微任务队列在每个宏任务之后、下一个宏任务之前被清空。

**4. 微任务执行中又产生了微任务，会怎样？**

> 会继续执行，直到队列清空。微任务是"一次清空"，不是"一次取一个"。

**5. 微任务执行中又产生了宏任务，会怎样？**

> 新宏任务排到宏任务队列**末尾**，等当前这轮微任务清完、再取完前面排队的宏任务，才轮到它。

**6. `await` 后面的代码什么时候执行？**

> 被包装成微任务，在 `await` 的值完成后、当前同步代码跑完之后执行。

---

## 八、四句话总结

1. **JS 单线程**：靠异步"不等待"，而不是"同时做"。
2. **任务分两种**：宏任务（`setTimeout`、I/O、事件）和微任务（`Promise.then` 等）。
3. **一轮循环四步**：执行同步 → 清空微任务 → 渲染（浏览器）→ 取一个宏任务。
4. **微任务一次清空，宏任务一次取一个**——这就是 `Promise.then` 总比 `setTimeout(0)` 先执行的全部原因。

记住这张图，再遇到输出顺序题，就按"同步 → 微任务 → 宏任务"一行行排，答案自然出来。
