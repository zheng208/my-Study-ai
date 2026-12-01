# 一篇讲透 Promise：从同步异步到工作原理

> 文中代码都可以直接运行，输出就是真实结果。第三部分有一张原理图，建议对着代码看。

## 先看一个输出顺序

```js
console.log('1')
setTimeout(() => console.log('2'), 0)
console.log('3')
```

如果你觉得是 `1 2 3`，那就对了——很多人第一次都这么猜。实际输出是：

```
1
3
2
```

`setTimeout` 明明写的是 0 毫秒，为什么排在最后？

答案藏在"同步"和"异步"这两个词里。而 Promise，正是 JS 处理异步最主流的方案。

---

## 一、同步与异步

### 1.1 JS 是单线程的

JS 在浏览器里只有**一个主线程**，同一时刻只能执行一段代码。这意味着：

```js
console.log('开始')
// 假设这里有一个耗时 3 秒的计算
console.log('结束')
```

这 3 秒里，页面会卡住——不能点击、不能滚动、不能渲染。这就是**阻塞**。

### 1.2 耗时任务为什么不能"等"

网络请求、读文件、定时器这些任务，耗时不可控。如果让主线程干等，页面就死机了。所以 JS 把它们交给宿主环境（浏览器/Node）去处理：

- 主线程继续跑后面的代码；
- 任务完成后，宿主把回调排进队列；
- 主线程空闲时，再从队列里取出来执行。

这就是**异步**：不等待结果，先干别的，结果好了再通知我。

### 1.3 同步与异步的区别

| | 同步 | 异步 |
| --- | --- | --- |
| 执行方式 | 必须等上一行做完 | 先登记，稍后执行 |
| 是否会阻塞 | 会 | 不会 |
| 结果获取方式 | 直接拿返回值 | 通过回调拿到 |

```js
// 同步：立刻拿到结果
const sum = 1 + 2
console.log(sum)   // 3

// 异步：结果要等，只能通过回调拿
setTimeout(() => {
  console.log('3 秒后拿到结果')
}, 3000)
```

---

## 二、事件循环：宏任务与微任务

异步任务不是随便插队执行的，它们有一套明确的规则，叫**事件循环（Event Loop）**。

简化后的模型有三部分：

- **调用栈**：正在执行的代码；
- **微任务队列**：`Promise.then` 的回调、`queueMicrotask` 等；
- **宏任务队列**：`setTimeout`、`setInterval`、事件回调、网络请求回调等。

执行顺序：

1. 先把同步代码执行完（清空调用栈）；
2. 清空**所有**微任务；
3. 取**一个**宏任务执行；
4. 再清空微任务；
5. 重复 3、4。

```js
console.log('script start')

setTimeout(() => console.log('setTimeout'), 0)

Promise.resolve().then(() => console.log('promise1'))
Promise.resolve().then(() => console.log('promise2'))

console.log('script end')
```

输出：

```
script start
script end
promise1
promise2
setTimeout
```

拆开看：

1. 同步代码先跑：打印 `script start`、`script end`；
2. `setTimeout` 的回调进**宏任务**队列；
3. 两个 `then` 的回调进**微任务**队列；
4. 同步代码结束，清空微任务：`promise1`、`promise2`；
5. 再取宏任务：`setTimeout`。

**微任务永远比宏任务先执行**，这就是 `setTimeout(..., 0)` 排在 Promise 后面的原因。

> 记住一句话：`then` 的回调不是"立刻执行"，而是"放进微任务队列，等当前代码跑完再执行"。

---

## 三、Promise 是干什么的

### 3.1 回调函数的问题

如果几个异步任务要**按顺序**执行，用回调就得嵌套：

```js
function cook(callback) {
  setTimeout(() => {
    console.log('菜做好了')
    callback()
  }, 1000)
}

function eat(callback) {
  setTimeout(() => {
    console.log('饭吃饱了')
    callback()
  }, 1000)
}

function wash() {
  setTimeout(() => console.log('碗洗完了'), 1000)
}

// 回调写法：一层套一层
cook(() => {
  eat(() => {
    wash()
  })
})
```

三个任务还能看，五六个就变成了"回调地狱"：

```
cook(() => {
  eat(() => {
    wash(() => {
      sleep(() => {
        work(() => { ... })
      })
    })
  })
})
```

问题不只是丑：

- **嵌套太深**，读代码要来回跳；
- **错误处理分散**，每个回调都得单独判断；
- **流程不清晰**，看不出"先做什么、后做什么"。

### 3.2 Promise 的写法

改成 Promise：

```js
cook()
  .then(() => eat())
  .then(() => wash())
  .catch(err => console.log('出错了：', err))
```

同样的流程，变成一条**竖直的链**：顺序一眼看清，错误一个 `catch` 兜底。

这就是 Promise 的核心价值：**把嵌套的回调，变成线性的链式调用。**

---

## 四、Promise 的基本语法

```js
const p = new Promise((resolve, reject) => {
  // executor：构造时立刻同步执行
  if (成功) {
    resolve(结果)     // 状态 → fulfilled
  } else {
    reject(原因)      // 状态 → rejected
  }
})
```

三个角色：

| 角色 | 作用 |
| --- | --- |
| `resolve` | 把状态改成 `fulfilled`，并保存结果 |
| `reject` | 把状态改成 `rejected`，并保存原因 |
| `then` | 注册成功/失败的回调，返回**新的** Promise |

```js
const p = new Promise((resolve, reject) => {
  setTimeout(() => resolve('数据'), 1000)
})

p.then(data => {
  console.log('成功：', data)     // 成功：数据
}).catch(err => {
  console.log('失败：', err)
})
```

`.catch(fn)` 本质上是 `.then(null, fn)` 的简写，只处理失败。

---

## 五、Promise 的工作原理（重点）

![Promise 工作原理：状态机、微任务队列与事件循环](promise-principle.png)

### 5.1 executor 是同步执行的

`new Promise(fn)` 里的 `fn` 会**立刻执行**，不会等：

```js
console.log('before')

new Promise((resolve) => {
  console.log('executor')
  resolve()
})

console.log('after')
```

输出：

```
before
executor
after
```

所以：**Promise 一创建，里面的代码就开始跑了**。很多人以为"创建 Promise 会推迟执行"，这是第一个误区。

### 5.2 状态只能变一次

Promise 有三种状态：

| 状态 | 含义 | 触发 |
| --- | --- | --- |
| `pending` | 等待中 | 初始状态 |
| `fulfilled` | 成功 | 调用 `resolve()` |
| `rejected` | 失败 | 调用 `reject()` |

规则：**只能从 `pending` 变成其中一个，且不可逆。**

```js
const p = new Promise((resolve, reject) => {
  resolve('ok')
  reject('err')                 // 已经变过状态了，这行无效
  console.log('resolve 之后代码还会执行')
})

p.then(v => console.log('then:', v))
 .catch(e => console.log('catch:', e))
```

输出：

```
resolve 之后代码还会执行
then: ok
```

`reject` 没有生效，`catch` 也没有执行。但注意：**状态不可逆，不代表代码会停**——`resolve()` 后面那行 `console.log` 照样执行，只是它改变不了状态了。

### 5.3 `then` 的回调是微任务

```js
Promise.resolve().then(() => console.log('then'))
console.log('同步')
```

输出：

```
同步
then
```

`then` 注册的回调不会立刻执行，而是被放进**微任务队列**，等当前同步代码跑完再执行。所以：

```js
const p = Promise.resolve('ok')
p.then(v => console.log(v))
console.log('这行先打印')
```

输出一定是"这行先打印"，然后才是 `ok`。

### 5.4 `then` 返回一个新的 Promise

这是链式调用的基础：

```js
Promise.resolve(1)
  .then(v => {
    console.log('第一个 then：', v)   // 1
    return v + 1
  })
  .then(v => {
    console.log('第二个 then：', v)   // 2
  })
```

**`then` 的返回值，会作为下一个 `then` 的参数**。规则有三条：

**① 返回普通值** → 下一个 `then` 直接收到它：

```js
Promise.resolve(1)
  .then(v => v + 1)
  .then(v => console.log(v))   // 2
```

**② 返回一个 Promise** → 会等它完成，再继续：

```js
Promise.resolve()
  .then(() => {
    return new Promise(resolve => setTimeout(() => resolve('inner'), 100))
  })
  .then(v => console.log(v))   // inner（等 100ms 后才打印）
```

**③ 抛错** → 直接跳到后面的 `catch`：

```js
Promise.resolve()
  .then(() => {
    throw new Error('出错了')
  })
  .then(() => console.log('不会执行'))
  .catch(e => console.log(e.message))   // 出错了
```

这三条是 Promise 链的"交通规则"，所有复杂的链式调用都由它们组合而成。

### 5.5 值穿透

如果 `then` 里传的不是函数（比如 `null`），值会直接往后传：

```js
Promise.resolve(1)
  .then(null)
  .then(v => console.log(v))   // 1
```

这个特性让 `.catch` 可以放在链的任何位置，中间的空 `then` 不会截断数据流。

### 5.6 一次完整的执行顺序

```js
console.log(1)

setTimeout(() => console.log(2), 0)

Promise.resolve().then(() => console.log(3))

new Promise(resolve => {
  console.log(4)
  resolve()
}).then(() => console.log(5))

console.log(6)
```

输出：

```
1
4
6
3
5
2
```

逐步拆：

1. 同步：`1`；
2. `setTimeout` 的回调进宏任务队列；
3. `Promise.resolve().then` 的回调进微任务队列；
4. `new Promise` 的 executor **同步执行**，打印 `4`；`resolve` 后，它的 `then` 回调进微任务队列；
5. 同步：`6`；
6. 同步结束，清空微任务：`3`、`5`；
7. 取宏任务：`2`。

---

## 六、手写一个 Promise

理解原理最好的方式是自己写一遍。下面是一个**教学版**，能跑通前面所有的链式调用。

### 6.1 先看几个常见的错误写法

```js
function Promise(fn) {
  this.status = 'pending'
  this.arr = [thenCB]        // ① thenCB 从哪来？
  this.catchArr = []
  // ...
}
```

这段代码有三个致命问题：

1. **`thenCB` 在构造时并不存在**——`then` 是后来才注册的，构造时不该引用它；
2. **`then` 没有返回新 Promise**——所以不能链式调用；
3. **`resolve` 时同步执行回调**——而真实的 Promise 是把回调放进微任务队列。

### 6.2 完整实现

```js
function MyPromise(executor) {
  const self = this
  this.state = 'pending'
  this.value = undefined
  this.handlers = []          // 存放 then 注册的回调

  function settle(state, value) {
    if (self.state !== 'pending') return   // 状态只能变一次
    self.state = state
    self.value = value
    queueMicrotask(function () {           // 回调进微任务队列
      self.handlers.forEach(function (fn) { fn() })
      self.handlers = []
    })
  }

  function resolve(v) { settle('fulfilled', v) }
  function reject(e) { settle('rejected', e) }

  try {
    executor(resolve, reject)              // executor 同步执行
  } catch (e) {
    reject(e)                              // executor 里抛错 → 失败
  }
}

MyPromise.prototype.then = function (onFulfilled, onRejected) {
  const self = this

  return new MyPromise(function (resolve, reject) {
    function run() {
      const cb = self.state === 'fulfilled' ? onFulfilled : onRejected

      if (typeof cb !== 'function') {      // 值穿透
        self.state === 'fulfilled' ? resolve(self.value) : reject(self.value)
        return
      }

      try {
        const result = cb(self.value)
        if (result instanceof MyPromise) { // 返回 Promise → 等它
          result.then(resolve, reject)
        } else {
          resolve(result)                  // 返回值 → 下一个 then
        }
      } catch (e) {
        reject(e)                          // 回调里抛错 → 失败
      }
    }

    if (self.state === 'pending') {
      self.handlers.push(run)              // 还没定状态，先存起来
    } else {
      queueMicrotask(run)                  // 已经定状态了，直接排进微任务
    }
  })
}

MyPromise.prototype.catch = function (onRejected) {
  return this.then(null, onRejected)
}

MyPromise.resolve = function (v) {
  return new MyPromise(function (resolve) { resolve(v) })
}
```

### 6.3 验证

**① 链式调用**

```js
MyPromise.resolve(1)
  .then(v => v + 1)
  .then(v => console.log(v))
```

输出：

```
2
```

**② 异步 resolve**

```js
new MyPromise(function (resolve) {
  setTimeout(() => resolve('ok'), 10)
}).then(v => console.log(v))
```

输出：

```
ok
```

**③ 失败走 catch**

```js
new MyPromise(function (resolve, reject) {
  reject(new Error('boom'))
}).catch(e => console.log(e.message))
```

输出：

```
boom
```

对照 6.1 的三个问题：`handlers` 从空数组开始、`then` 返回新 Promise、回调用 `queueMicrotask` 排队——三个都修好了。

---

## 七、常用 API

| 方法 | 作用 | 结果 |
| --- | --- | --- |
| `Promise.all([...])` | 全部成功才成功 | 结果数组（顺序与传入一致） |
| `Promise.race([...])` | 第一个完成的决定结果 | 那个结果 |
| `Promise.allSettled([...])` | 等全部完成，不管成功失败 | 每项的状态和值 |
| `Promise.any([...])` | 第一个成功的 | 那个结果 |

```js
const p = (v, ms) => new Promise(r => setTimeout(() => r(v), ms))

Promise.all([p(1, 30), p(2, 10)]).then(v => console.log(v))
// [ 1, 2 ] —— 顺序按传入的顺序，不是完成的顺序

Promise.race([p('慢', 30), p('快', 10)]).then(v => console.log(v))
// 快

Promise.allSettled([
  Promise.resolve('ok'),
  Promise.reject(new Error('fail'))
]).then(r => console.log(r.map(x => x.status)))
// [ 'fulfilled', 'rejected' ]

Promise.any([
  Promise.reject(new Error('a')),
  p('b', 10)
]).then(v => console.log(v))
// b
```

---

## 八、六个高频坑

**① `then` 里忘了 `return`**

```js
Promise.resolve()
  .then(() => {
    cook()          // ❌ 没 return，下一个 then 拿不到结果
  })
  .then(() => console.log('会立刻执行'))
```

**② 在 executor 里写异步逻辑，却以为它会同步完成**

```js
new Promise(resolve => {
  setTimeout(() => resolve('ok'), 1000)
}).then(v => console.log(v))   // 1 秒后才执行
```

**③ `catch` 放错位置**

```js
p.then(fn)
 .then(fn2)
 .catch(err => {})   // ✅ 能捕获前面所有环节的错误

p.catch(err => {})
 .then(fn)           // ❌ catch 之后的错误它管不到
```

**④ `then` 里返回了 Promise，却忘了它会"多等一层"**

```js
.then(() => fetch(url))
.then(res => res.json())   // ✅ 这里拿到的是 fetch 的结果
```

**⑤ `new Promise` 里又 `new Promise`**

```js
new Promise(resolve => {
  new Promise(r => r(1)).then(resolve)   // 多余，直接 return 就行
})
```

**⑥ 忘了处理失败**

```js
fetch(url)
  .then(res => res.json())
  // ❌ 没有 catch，网络错误会变成"未捕获的 Promise 错误"
```

---

## 九、3 道自测题

**第 1 题**

```js
console.log('A')
setTimeout(() => console.log('B'), 0)
Promise.resolve().then(() => console.log('C'))
console.log('D')
```

> `A D C B`。同步先，微任务（C）次之，宏任务（B）最后。

**第 2 题**

```js
Promise.resolve(1)
  .then(v => v + 1)
  .then(v => { console.log(v); return v * 2 })
  .then(v => console.log(v))
```

> `2` 然后 `4`。第一个 then 返回 2，第二个打印 2 并返回 4，第三个打印 4。

**第 3 题**

```js
new Promise((resolve, reject) => {
  reject('失败')
  resolve('成功')
}).then(v => console.log('then:', v))
  .catch(e => console.log('catch:', e))
```

> `catch: 失败`。状态只能变一次，`reject` 先执行，后面的 `resolve` 无效，所以走 `catch`。

---

## 十、四句话总结

1. **同步阻塞，异步靠回调**；异步任务的执行顺序由事件循环决定：同步 → 微任务 → 宏任务。
2. **Promise 是一个状态机**：`pending` 只能变一次，变成 `fulfilled` 或 `rejected`，不可逆。
3. **`then` 注册回调、返回新 Promise**：返回值决定下一个 `then` 收到什么；返回 Promise 会等待；抛错会跳到 `catch`。
4. **`then` 的回调是微任务**，所以 `Promise` 永远比 `setTimeout(..., 0)` 先执行。

理解这四点，`async/await` 只是它的语法糖，学起来会轻松很多。
