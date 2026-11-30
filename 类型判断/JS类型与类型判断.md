# 一篇讲透 JS 的类型和类型判断

> 文中代码都可以直接运行，输出就是真实结果。配图建议对着代码一起看。

## 先看四个"看不懂"的结果

```js
console.log(typeof null)              // 'object'
console.log(typeof [])                // 'object'
console.log(typeof function () {})    // 'function'
console.log([] instanceof Object)     // true
```

`null` 明明表示"空",却被认成对象；数组是对象,却和普通对象分不开；函数也是对象,`typeof` 却单独给它一个名字。

这些问题都指向同一件事：**JS 的类型体系有两套"分类方式"——值本身是什么类型,和值在内存里怎么存。** 搞清这两件事,类型判断就不需要背了。

---

## 一、JS 有哪些类型

JS 的值分两大类。

**原始类型（7 种）**

| 类型 | 例子 | 说明 |
| --- | --- | --- |
| string | `'hello'` | 字符串 |
| number | `1`、`3.14`、`NaN` | 所有数字,包括小数和 `NaN` |
| boolean | `true` / `false` | 布尔 |
| undefined | `undefined` | 未定义 |
| null | `null` | 空值 |
| symbol | `Symbol('s')` | 独一无二的值 |
| bigint | `100n` | 超大整数 |

**引用类型（对象类型）**

`object` 是唯一一种引用类型。平时说的数组、函数、日期,本质上都是对象：

```js
console.log(typeof [])                 // object
console.log(typeof function () {})     // function（特例）
console.log(typeof new Date())         // object
```

两条实用的判断标准：

1. **能不能加属性**：原始类型不能（`'hello'.x = 1` 无效），引用类型可以；
2. **赋值时复制什么**：原始类型复制值,引用类型复制地址。这是下一节的重点。

---

## 二、值存在哪：栈与堆

引擎存储这两类值的方式不一样：

- **原始类型**：值直接存在**栈**里,变量名和值挨在一起；
- **引用类型**：对象的本体存在**堆**里,变量只存一个**地址**,地址存在栈里。

![一次赋值,到底复制了什么](type-stack-heap.png)

这个差别,决定了两件所有人都踩过的事。

### 2.1 赋值：复制值 vs 复制地址

```js
let a = 100
let b = a
b = 200
console.log(a)   // 100 —— 复制的是值,改 b 不影响 a
```

```js
let obj = { name: 'Tom' }
let obj2 = obj
obj2.name = 'Jerry'
console.log(obj.name)   // Jerry —— 复制的是地址,两个变量指向同一个对象
```

**引用类型的赋值不会复制对象本身**,只是多了一个指向它的变量。所以改任何一个,另一个都"看得见"。

### 2.2 传参：也是复制

把对象传给函数,传的同样是地址：

```js
var obj = {
  name: 'Tom',
  age: 18
}

function foo(o) {
  var person = {}          // 新建一个空对象
  person.name = o.name
  person.age = o.age       // 把值抄过来
  o.age = 20               // 改的是传进来的那个对象
  console.log(obj)
  console.log(person)
}

obj.age = 19
foo(obj)
```

输出：

```
{ name: 'Tom', age: 20 }
{ name: 'Tom', age: 19 }
```

两个细节：

- `o` 和 `obj` 指向**同一个对象**,所以 `o.age = 20` 把外面的 `obj.age` 也改了；
- `person` 是函数里新建的对象,`person.age = o.age` 抄的是**当时的数字**（19）,之后 `o.age` 变成 20 也影响不到它。

**"复制对象"和"复制引用"是两件完全不同的事。**

### 2.3 浅拷贝：只复制了第一层

```js
var person = {
  name: 'Tom',
  age: 18,
  like: {
    sport: '篮球',
    music: '摇滚'
  }
}

var person2 = {
  name: 'Jerry',
  age: person.age,
  like: person.like      // 这里复制的是 like 的地址
}

person.like.sport = '足球'
console.log(person2)
```

输出：

```
{ name: 'Jerry', age: 18, like: { sport: '足球', music: '摇滚' } }
```

`person2.like` 和 `person.like` 是**同一个对象**。所以改 `person.like.sport`,`person2.like.sport` 也跟着变。

这就是"浅拷贝"：只复制了对象的第一层,嵌套的对象仍然共用。想彻底断开,得用深拷贝。

---

## 三、`const` 为什么能改对象的属性

面试常问："`const` 不是常量吗,为什么 `obj.age = 20` 还能成功？"

因为 `const` 锁的是**变量绑定**,不是"对象内容"：

```js
const obj = { age: 18 }

obj.age = 20        // ✅ 可以：改的是对象的属性
console.log(obj)    // { age: 20 }

obj = { age: 30 }   // ❌ TypeError: Assignment to constant variable.
```

- 原始类型：变量里存的就是值,`const` 后不能重新赋值；
- 引用类型：变量里存的是**地址**,`const` 保证地址不变——至于地址指向的那个对象里有什么,`const` 管不着。

一句话：**`const` 保证"这个变量一直指向同一个东西",不保证"这个东西不变"。**

---

## 四、类型判断的四件套

JS 没有完美的"一个函数判断所有类型",只有四种工具,各有各的适用范围。

### 4.1 `typeof`：判断原始类型

```js
console.log(typeof 'hello')       // string
console.log(typeof 1)             // number
console.log(typeof true)          // boolean
console.log(typeof undefined)     // undefined
console.log(typeof Symbol('s'))   // symbol
console.log(typeof 100n)          // bigint
console.log(typeof null)          // object  ← 坑
console.log(typeof {})            // object
console.log(typeof [])            // object
console.log(typeof function () {})// function
```

**能准确判断**：除 `null` 以外的所有原始类型。
**不能区分**：对象、数组、日期,全是 `object`；只有函数是 `function`。

**为什么 `typeof null` 是 `object`？**

这来自 JS 早期的实现：引擎在值的最低位存"类型标签",对象的标签是 `000`。而 `null` 在机器里是一整串 `0`,和对象长得一样,于是被判成了 `object`。

这个 bug 出现得太早,修了会让大量老代码挂掉,所以一直保留到今天。判断 `null` 不要用 `typeof`：

```js
const isNull = (v) => v === null
```

### 4.2 `instanceof`：判断"是不是某个构造函数的实例"

```js
console.log([] instanceof Array)          // true
console.log([] instanceof Object)         // true
console.log({} instanceof Array)          // false
console.log(function () {} instanceof Function)  // true
console.log(new Date() instanceof Date)   // true
```

**原理是沿原型链找**：沿着 `a.__proto__` 一路往上,只要中途遇到 `b.prototype`,就返回 `true`；一直找到 `null` 还没遇到,就是 `false`。

`[] instanceof Object` 为 `true`,是因为 `Array.prototype.__proto__` 就是 `Object.prototype`——数组也是对象。

**局限**：只能判断引用类型。原始类型没有原型链,所以：

```js
console.log('hello' instanceof String)   // false
console.log(1 instanceof Number)         // false
```

### 4.3 `Object.prototype.toString.call()`：最准的一个

```js
console.log(Object.prototype.toString.call([]))         // [object Array]
console.log(Object.prototype.toString.call({}))         // [object Object]
console.log(Object.prototype.toString.call(null))       // [object Null]
console.log(Object.prototype.toString.call(undefined))  // [object Undefined]
console.log(Object.prototype.toString.call(new Date())) // [object Date]
console.log(Object.prototype.toString.call(function () {})) // [object Function]
```

它返回固定格式 `[object 类型名]`,把类型名截出来就完事：

```js
function getType(v) {
  return Object.prototype.toString.call(v).slice(8, -1)
}

console.log(getType([]))         // Array
console.log(getType(null))       // Null
console.log(getType(100n))       // BigInt
```

三个为什么：

- **为什么要用 `call`？** 因为很多对象自己重写了 `toString`：`[1, 2].toString()` 返回 `"1,2"`,不是类型。要借用 `Object.prototype` 上那个"原始版本",再用 `call` 把 `this` 指过去。
- **`slice(8, -1)` 是什么意思？** `[object Array]` 前 8 个字符是 `[object `,最后一个是 `]`,掐头去尾正好剩下 `Array`。
- **它读的是什么？** 读的是值内部的类型标签（早期叫 `[[Class]]`）,这个标签由引擎维护,用户改不了。

### 4.4 `Array.isArray()`：专治数组

```js
console.log(Array.isArray([]))           // true
console.log(Array.isArray({}))           // false
console.log(Array.isArray('[]'))         // false
console.log(Array.isArray(new Array(3))) // true
```

为什么不直接用 `instanceof Array`？因为 `instanceof` 依赖原型链,如果数组来自**另一个全局环境**（比如页面里嵌套的 iframe）,原型链对不上,`instanceof` 会误判。`Array.isArray` 由引擎直接判断,没有这个问题。

### 4.5 四个工具怎么选

| 工具 | 能判断什么 | 判断不了什么 |
| --- | --- | --- |
| `typeof` | 除 null 外的原始类型、函数 | 数组、日期、null |
| `instanceof` | 引用类型的"继承关系" | 原始类型 |
| `toString.call` | 几乎全部类型 | 需要多写几行 |
| `Array.isArray` | 只判断数组,但最可靠 | 其他类型 |

日常经验：**先 `typeof` 粗筛,`null` 单独判,数组用 `isArray`,其余细分用 `toString.call`。**

---

## 五、手写 `instanceof`

理解原理之后,自己实现一个并不难。思路：**沿着左边对象的原型链往上爬,看能不能遇到右边的 `prototype`。**

很多人的第一版会写成这样：

```js
function myInstanceof(l, r) {
  if (typeof l !== 'object' || l == null || typeof l !== 'function') {
    return false
  }
  // ...沿原型链查找
}
```

看起来很严谨,实际上**永远返回 false**。因为对任何对象来说,`typeof l !== 'function'` 都是 `true`,三个条件用 `||` 连起来,整个 `if` 必然成立。

正确的前置判断应该是"既不是对象、也不是函数"才返回 false：

```js
function myInstanceof(l, r) {
  // 原始类型直接排除
  if (l === null || (typeof l !== 'object' && typeof l !== 'function')) {
    return false
  }

  let proto = Object.getPrototypeOf(l)
  while (proto !== null) {
    if (proto === r.prototype) return true
    proto = Object.getPrototypeOf(proto)
  }
  return false
}
```

验证：

```js
console.log(myInstanceof([], Array))            // true
console.log(myInstanceof([], Object))           // true
console.log(myInstanceof({}, Object))           // true
console.log(myInstanceof(function () {}, Function)) // true
console.log(myInstanceof('a', String))          // false
```

和原生 `instanceof` 的结果一致。

---

## 六、五个最常见的判断场景

```js
const isNull = (v) => v === null              // null
const isUndefined = (v) => v === undefined    // undefined
const isArray = Array.isArray                 // 数组
const isPlainObject = (v) =>                  // 普通对象（排除数组、日期等）
  Object.prototype.toString.call(v) === '[object Object]'
const isRealNaN = Number.isNaN                // NaN
```

验证一下最后两个：

```js
console.log(isPlainObject({}))          // true
console.log(isPlainObject([]))          // false
console.log(isPlainObject(new Date()))  // false

console.log(isNaN('abc'))               // true  ← 会先转数字,再判断
console.log(Number.isNaN('abc'))        // false ← 只认真正的 NaN
```

`isNaN` 会把参数先转成数字（`Number('abc')` 是 `NaN`）,所以字符串也会被判成"是 NaN"。`Number.isNaN` 只对 `NaN` 本身返回 `true`,这才是你要的。

同理,`NaN === NaN` 是 `false`,判断 `NaN` 不能用 `===`。

---

## 七、6 道自测题

**1. `typeof null` 是什么？为什么？**
> `'object'`。早期引擎用低位存类型标签,`null` 全 0,和对象标签相同,是历史遗留的 bug。

**2. `typeof []` 是什么？怎么准确判断数组？**
> `'object'`。用 `Array.isArray([])`。

**3. `[] instanceof Object` 为什么是 true？**
> `Array.prototype.__proto__` 就是 `Object.prototype`,原型链能一路找到。

**4. `'hello' instanceof String` 为什么是 false？**
> `'hello'` 是原始类型,没有原型链。`instanceof` 只能判断引用类型。

**5. 怎么判断一个值是不是普通对象（排除数组、日期）？**
> `Object.prototype.toString.call(v) === '[object Object]'`。

**6. `isNaN('abc')` 和 `Number.isNaN('abc')` 有什么区别？**
> 前者先把 `'abc'` 转成数字得到 `NaN`,所以返回 `true`；后者只判断参数本身是不是 `NaN`,返回 `false`。

---

## 附录：`call` 为什么能用？手写一个

前面 4.3 用了 `Object.prototype.toString.call(x)`，你可能会问：`call` 是哪来的？为什么任何函数都能点出来？

### 它来自原型链

函数也是对象，它的原型是 `Function.prototype`，而 `call` / `apply` / `bind` 正好定义在这里：

```js
function foo() {}

console.log(foo.call === Function.prototype.call)        // true
console.log(Object.hasOwn(foo, 'call'))                  // false —— 不是函数自己的
console.log(Object.hasOwn(Function.prototype, 'call'))   // true  —— 在原型上
```

所以 `foo.call(...)` 的查找路径是：`foo` 自身 → `foo.__proto__`（也就是 `Function.prototype`）→ 命中 `call`。

"所有函数都能用 `call`"就是这么来的，没有魔法，就是原型链。

### 调用函数时，`this` 是怎么被塞进去的

引擎内部调用任何一个函数，走的都是同一个内部方法 `[[Call]]`，它的参数里有一个 `thisArg`。

- 写 `obj.fn()` 时，引擎自动把 `obj` 当作 `thisArg` 传进去；
- 写 `fn()` 时，传进去的是 `undefined`（非严格模式下会被替换成全局对象）；
- `call` 做的事，就是**让你亲手指定这个 `thisArg`**。

```js
fn.call(obj, a, b)   // 相当于：把本次调用的 thisArg 设为 obj，再执行 fn(a, b)
```

规范里，`Function.prototype.call` 最终会走到 `Call(fn, thisArg, args)`，效果等同 `Reflect.apply`。所以 `call` **并没有改变函数本身**，只是换掉了这一次调用的 `thisArg`。

### 手写一个 `myCall`

最巧妙的一步：**借用"方法调用"来指定 `this`**。把函数临时挂到目标对象上，再以 `context.fn()` 的形式调用它，`this` 自然就是 `context`。

```js
Function.prototype.myCall = function (context, ...args) {
  context = context == null ? globalThis : Object(context)

  const key = Symbol('fn')     // 独一无二的键，避免覆盖对象原有属性
  context[key] = this          // this 就是被调用的那个函数
  const result = context[key](...args)   // 以方法形式调用，this 变成 context
  delete context[key]          // 用完清理，不污染对象
  return result                // 把原函数的返回值带出去
}
```

逐行解释：

| 代码 | 为什么这么写 |
| --- | --- |
| `this` | 在 `foo.myCall(obj)` 里，`this` 就是 `foo`——整段的关键 |
| `context == null ? globalThis` | 传 `null` / `undefined` 时，非严格模式下指向全局对象 |
| `Object(context)` | 传数字等原始类型时，先装箱成对象，才挂得上属性 |
| `Symbol('fn')` | 用独一无二的键，防止和对象已有属性撞名 |
| `context[key] = this` | 把函数临时"借"给 context |
| `context[key](...args)` | 以方法形式执行，`this` 就是 `context` |
| `delete context[key]` | 用完立刻删除，对象保持干净 |
| `return result` | 原函数如果有返回值，要原样返回 |

验证：

```js
function greet(greeting, punct) {
  return greeting + ', ' + this.name + punct
}

console.log(greet.myCall({ name: '张三' }, '你好', '！'))   // 你好, 张三！
```

`apply` 和 `bind` 可以基于 `myCall` 写出来：

```js
Function.prototype.myApply = function (context, args) {
  return this.myCall(context, ...(args || []))
}

Function.prototype.myBind = function (context, ...args) {
  const fn = this
  return function (...rest) {
    return fn.myCall(context, ...args, ...rest)
  }
}
```

### 三个提醒

1. 原生 `call` 在**严格模式**下不会把 `null` 换成全局对象，上面的实现为了简单做了兼容处理，生产环境请用原生版本；
2. 完整的 `bind` 还要处理 `new` 的情况（用 `new` 调用时忽略绑定的 `this`），上面是最小版本；
3. 不要真的往 `Function.prototype` 上加方法，会污染所有函数。这里只是用来理解原理。

---

## 八、三条总结

1. **类型有两套视角**：一套是值"是什么"（原始类型 / 引用类型）,一套是值"怎么存"（存栈 / 存堆地址）。后者决定了赋值和传参的行为。
2. **引用类型赋值不会复制对象**,只复制地址；嵌套对象被浅拷贝时仍然共用。
3. **判断类型没有银弹**：`typeof` 管原始类型和函数,`instanceof` 管原型链,`toString.call` 最准,`Array.isArray` 专管数组。

遇到"这个值到底是什么"的问题,先想清楚你要判断的是**类型**还是**原型归属**,再挑工具,基本不会错。
