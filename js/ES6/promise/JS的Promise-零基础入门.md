# Promise 入门：用「点外卖」就能看懂

> 这篇只用到你已经会的东西：`console.log`、函数、`setTimeout`。没有微任务、没有手写实现、没有 async/await。
> 代码都能直接跑，输出就是真实结果。

## 一、先分清「同步」和「异步」

**同步**：排队买奶茶，轮到你之前只能等着。

```js
console.log('第一步')
console.log('第二步')
console.log('第三步')
// 123 按顺序打印
```

**异步**：点外卖。下单之后你不用站在门口等，可以继续干别的，外卖到了再通知你。

```js
console.log('先点外卖')

setTimeout(function () {
  console.log('外卖到了')
}, 2000)

console.log('等的时候看会儿书')
```

输出：

```
先点外卖
等的时候看会儿书
外卖到了
```

关键在第 2 行：`setTimeout` 只是**登记了一个"2 秒后要做的事"**，然后就立刻返回了，后面的代码照常执行。所以"看会儿书"排在"外卖到了"前面。

这就是异步：**不等待，先干别的，结果好了再通知你。**

---

## 二、回调函数：做好了叫我

异步任务做完之后要通知你，办法是传一个**回调函数**进去：

```js
function orderFood(callback) {
  console.log('下单成功，开始做饭')

  setTimeout(function () {
    console.log('饭做好了')
    callback()          // 通知：做好了，调用你传进来的函数
  }, 1000)
}

orderFood(function () {
  console.log('去取餐')
})
```

输出：

```
下单成功，开始做饭
饭做好了
去取餐
```

`orderFood` 里那个 `callback()`，就是你传进去的"取餐"动作。**"等上一个做完，再做下一个"就是这么实现的。**

### 问题：一层套一层

如果要做三件事：做饭 → 吃饭 → 洗碗，用回调就会变成这样：

```js
cook(function () {
  eat(function () {
    wash()
  })
})
```

三件还行，六件呢？

```js
cook(function () {
  eat(function () {
    wash(function () {
      sleep(function () {
        work(function () {
          ...
        })
      })
    })
  })
})
```

代码会向右缩进成一座"金字塔"，这就是常说的**回调地狱**：难读、难改、出错也不好看是哪一层出的。

---

## 三、Promise 就是一张「取餐小票」

点外卖时，付完钱你会拿到一张小票，上面写着**取餐号**和**状态**。

Promise 就是这张小票，它有三种状态：

| 状态 | 外卖里的意思 | 代码里的意思 |
| --- | --- | --- |
| `pending` | 制作中 | 事情还在进行 |
| `fulfilled` | 已出餐 | 成功，拿到结果 |
| `rejected` | 已取消 | 失败，拿到原因 |

![Promise 就是一张取餐小票](promise-ticket.png)

两个要点：

1. **小票只会有一个结果**：要么出餐，要么取消，不会既出餐又取消；
2. **状态变了就不会再变**。出餐之后，你随时可以凭小票去取餐；取消之后，也只能退款。

---

## 四、Promise 怎么写

### 4.1 造一张小票

```js
const p = new Promise(function (resolve, reject) {
  // 这里写"做饭"的过程
  setTimeout(function () {
    resolve('牛肉面')      // 做好了：出餐
  }, 1000)
})
```

- `new Promise(函数)` 里的函数会**立刻执行**，相当于"下单"；
- 做好之后调用 `resolve(结果)`，小票变成"已出餐"；
- 做不了就调用 `reject(原因)`，小票变成"已取消"。

### 4.2 拿结果：then 和 catch

```js
const p = new Promise(function (resolve, reject) {
  setTimeout(function () {
    resolve('牛肉面')
  }, 1000)
})

p.then(function (food) {
  console.log('拿到了：' + food)
})
```

输出：

```
拿到了：牛肉面
```

失败的情况：

```js
const p = new Promise(function (resolve, reject) {
  setTimeout(function () {
    reject(new Error('没食材了'))
  }, 1000)
})

p.then(function () {
  console.log('不会执行')
}).catch(function (err) {
  console.log('失败了：' + err.message)
})
```

输出：

```
失败了：没食材了
```

记住两句话：

- **成功 → `then`**：拿到了结果；
- **失败 → `catch`**：拿到了原因。

---

## 五、链式调用：把"套娃"变平

回到做饭 → 吃饭 → 洗碗。用 Promise 写，每一步都返回一个小票：

```js
function cook() {
  return new Promise(function (resolve) {
    setTimeout(function () {
      console.log('菜做好了')
      resolve()
    }, 1000)
  })
}

function eat() {
  return new Promise(function (resolve) {
    setTimeout(function () {
      console.log('吃完了')
      resolve()
    }, 1000)
  })
}

cook()
  .then(function () { return eat() })
  .then(function () { console.log('洗碗') })
```

输出：

```
菜做好了
吃完了
洗碗
```

对比一下回调版本：

```js
cook(function () {
  eat(function () {
    wash()
  })
})
```

**同样是三步，Promise 版本是竖着排的**，加一步就加一行 `.then`，不用再往里缩进。这就是它解决回调地狱的方式：**把嵌套变成排队**。

### 5.1 `then` 里 return 的东西，下一个 `then` 能拿到

```js
Promise.resolve(1)
  .then(function (v) {
    return v + 1        // 返回 2
  })
  .then(function (v) {
    console.log(v)      // 收到 2
  })
```

输出：`2`

如果 return 的是**另一个 Promise**，它会等那个完成，再继续：

```js
Promise.resolve()
  .then(function () {
    return cook()       // 返回小票，等它出餐
  })
  .then(function () {
    console.log('下一步')
  })
```

输出：

```
菜做好了
下一步
```

---

## 六、一个容易懵的地方：顺序

```js
console.log('A')

Promise.resolve().then(function () {
  console.log('B')
})

console.log('C')
```

输出：

```
A
C
B
```

`then` 里的代码**不会立刻执行**，它会等外面这一整段代码跑完，再执行。

所以：

- `new Promise` 里的代码是**立刻**执行的（下单）；
- `then` 里的代码是**等会儿**执行的（做好了才取餐）。

两件事不要混。

> 顺带一句：`Promise.resolve(值)` 是快捷写法，直接造一张"已经出餐"的小票，等价于 `new Promise(function (resolve) { resolve(值) })`。

---

## 七、三个常见错误

**① `then` 里忘了 `return`**

```js
Promise.resolve()
  .then(function () {
    cook()                 // ❌ 忘了 return
  })
  .then(function () {
    console.log('没等菜做好就先跑了')
  })
```

输出：

```
没等菜做好就先跑了
菜做好了
```

把 `cook()` 改成 `return cook()`，第二个 `then` 才会等菜做好。

**② 只写 `then`，不写 `catch`**

```js
fetch(url)
  .then(function (res) { return res.json() })
  // 没写 catch：网络出错时，没人处理
```

**③ 以为 `then` 会立刻执行**

```js
console.log('1')
Promise.resolve().then(function () { console.log('2') })
console.log('3')
```

输出是 `1 3 2`，不是 `1 2 3`。

---

## 八、小结

1. **同步**是排队干等，**异步**是先干别的、好了再通知。
2. **回调**能解决"按顺序执行"，但层数一多就变成回调地狱。
3. **Promise 是一张取餐小票**：`pending` → `fulfilled` / `rejected`，只能变一次。
4. **成功走 `then`，失败走 `catch`**；`then` 返回新小票，所以能一串串写下去。
5. **`new Promise` 里的代码立刻执行，`then` 里的代码等会儿执行**。

下一篇会讲 `async/await`——它只是 Promise 的另一种写法，把这套小票流程写得更像"同步代码"。先把这篇的小票概念用熟，学起来会轻松很多。
