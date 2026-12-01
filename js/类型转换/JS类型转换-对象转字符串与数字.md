# 一篇讲透 JS 类型转换：对象转字符串、转数字到底走哪条路

## 前言

面试里有一类题，几乎每次都能让人卡住：

```js
[] + {}        // ?
[] == false    // ?
+[]            // ?
```

猜一个答案不难，难的是被追问"为什么"时说不出所以然。

这类题看着零散，其实只有一条主线：**JS 在运算前会把两边的值转成同一种类型；原始类型之间直接转，对象则要先变成原始值。** 而"对象变原始值"这一步，又分字符串和数字两个方向——顺序刚好相反，这就是所有"怪结果"的源头。

这篇不堆口诀。我们先讲清四条转换规则，再把最绕的两个分支——**对象转字符串、对象转数字**——拆到底，最后用 12 道题验收。看完你应该能做到：给一段转换代码，不运行也能推出结果。

> 文中代码都可以直接运行，输出就是真实结果。第五、六节是全文重点，也是面试最爱考的部分。
> 规范部分参考 ES5.1（[Annotated ES5](http://es5.github.io/)），链接已标在对应位置。

## 四个看起来毫不相干的结果

```js
console.log([] + {})        // '[object Object]'
console.log([] == false)    // true
console.log(+[])            // 0
console.log(String({}))     // '[object Object]'
```

数组加对象，得到一串字符串；空数组和 `false` 居然相等；空数组转数字是 0。

这三个结果背后是同一套规则：**JS 在做运算之前，会先把两边的值转换成同一种类型**。规则不多，但对象转原始值这一步绕，绕明白了，上面所有"奇怪"的结果就都能推出来。

---

## 一、为什么要转换

JS 是**弱类型**语言：变量没有类型，值才有；而运算符只认特定类型。

```js
1 + 2          // 数字 + 数字 → 3
'1' + 2        // 字符串 + 数字 → '12'
'5' - 2        // 字符串 - 数字 → 3（减法只认数字）
```

同一个 `+`，两边都是数字时做加法，只要有一边是字符串就做拼接；而 `-`、`*`、`/` 只做数学运算，会先把两边都转成数字。

所以"类型转换"要回答两个问题：

1. **什么时候转**（显式调用，还是运算时隐式发生）；
2. **怎么转**（尤其是对象，它得先变成原始值）。

---

## 二、先认识四条转换规则

ECMAScript 把转换拆成四个抽象操作，`+`、`==`、`if` 这些都是在调用它们：

| 规则 | 作用 | 结果类型 |
| --- | --- | --- |
| `ToBoolean` | 转布尔 | `true` / `false` |
| `ToNumber` | 转数字 | number |
| `ToString` | 转字符串 | string |
| `ToPrimitive` | **对象转原始值** | 原始类型 |

前三个只处理原始类型之间的转换；一旦遇到对象，都得先走 `ToPrimitive`。

规范里对应的章节：

- [`§9.1 ToPrimitive`](http://es5.github.io/#x9.1)
- [`§8.12.8 [[DefaultValue]]`](http://es5.github.io/#x8.12.8)——对象转原始值的具体算法
- [`§9.3 ToNumber`](http://es5.github.io/#x9.3)、[`§9.8 ToString`](http://es5.github.io/#x9.8)

---

## 三、ToBoolean：最简单的一条

规则只有一句话：**只有少数几个值是 `false`，其余全是 `true`**。

假值一共 8 个：

```js
Boolean(false)      // false
Boolean(0)          // false
Boolean(-0)         // false
Boolean(0n)         // false
Boolean('')         // false
Boolean(null)       // false
Boolean(undefined)  // false
Boolean(NaN)        // false
```

除此以外全是真值，包括：

```js
Boolean([])         // true
Boolean({})         // true
Boolean('0')        // true  —— 非空字符串
Boolean('false')    // true  —— 非空字符串
```

这里最容易错的是 `[]` 和 `{}`：**空数组、空对象都是真值**。所以 `if ([])` 会进分支，`if ({})` 也会。

---

## 四、ToNumber 和 ToString：原始类型之间的转换

### 4.1 转数字

| 值 | `Number(x)` | 说明 |
| --- | --- | --- |
| `undefined` | `NaN` | |
| `null` | `0` | |
| `true` / `false` | `1` / `0` | |
| `''` | `0` | 空字符串是 0 |
| `'  12  '` | `12` | 自动去首尾空格 |
| `'12px'` | `NaN` | 不是纯数字就失败 |
| `'0x10'` | `16` | 支持十六进制 |
| `[]` | `0` | 对象，见第六节 |
| `[5]` | `5` | 对象，见第六节 |
| `[1, 2]` | `NaN` | 对象，见第六节 |
| `{}` | `NaN` | 对象，见第六节 |

注意 `null` 转数字是 `0`，而 `undefined` 转数字是 `NaN`——这一对经常考。

### 4.2 转字符串

| 值 | `String(x)` |
| --- | --- |
| `undefined` | `'undefined'` |
| `null` | `'null'` |
| `true` | `'true'` |
| `1` | `'1'` |
| `[]` | `''` |
| `[1, 2]` | `'1,2'` |
| `{}` | `'[object Object]'` |
| `function f() {}` | `'function f() {}'`（源码） |
| `/ab/g` | `'/ab/g'` |

---

## 五、重点一：对象怎么转字符串

### 5.1 什么时候会发生

```js
String(obj)          // 显式
`${obj}`             // 模板字符串
obj + ''             // 字符串拼接
alert(obj)           // 提示框
obj[anotherObj]      // 对象当属性键（会先转成字符串）
```

### 5.2 调用顺序：先 toString，后 valueOf

规范里对象转原始值走 [`ToPrimitive(input, hint)`](http://es5.github.io/#x9.1)，`hint` 是"提示"：

- `hint = 'string'` → 先调 `toString()`，拿不到原始值再调 `valueOf()`；
- `hint = 'number'`（或默认）→ 先调 `valueOf()`，再调 `toString()`。

所以转字符串时，**`toString` 优先**。

![对象转原始值的规则](type-to-primitive.png)

普通对象身上没有自定义的 `toString`，就会沿原型链找到 `Object.prototype.toString`，它返回固定的格式：

```js
console.log(String({}))     // [object Object]
console.log({} + '')        // [object Object]
```

这个 `'[object Object]'` 就是 [`§15.2.4.2 Object.prototype.toString`](http://es5.github.io/#x15.2.4.2) 的返回值：`[object ` + 内部类型标签 + `]`。之前讲类型判断时用的 `Object.prototype.toString.call(x)`，就是借用它。

### 5.3 内置对象的 toString 各不相同

| 值 | `String(x)` | 原因 |
| --- | --- | --- |
| `[]` | `''` | `Array.prototype.toString` 等于 `join('')` |
| `[1, 2]` | `'1,2'` | 同上，用逗号连接 |
| `{}` | `'[object Object]'` | `Object.prototype.toString` |
| `function f() {}` | `'function f() {}'` | `Function.prototype.toString` 返回源码 |
| `new Date()` | 日期字符串 | `Date.prototype.toString` |
| `/ab/g` | `'/ab/g'` | `RegExp.prototype.toString` |

### 5.4 自定义 toString

```js
const obj = {
  toString() {
    return 'hello'
  }
}

console.log(String(obj))   // hello
console.log(+obj)          // NaN
```

`String(obj)` 走了 `toString`，拿到 `'hello'`；而 `+obj` 走的是**数字**方向，先调 `valueOf`——普通对象的 `valueOf` 返回对象自身，不是原始值，于是再调 `toString` 拿到 `'hello'`，`Number('hello')` 是 `NaN`。

这就解释了为什么"同一个对象，转字符串有结果，转数字却是 NaN"。

---

## 六、重点二：对象怎么转数字

### 6.1 什么时候会发生

```js
Number(obj)      // 显式
+obj             // 一元加号
obj - 0          // 减法
obj * 1          // 乘法
obj > 0          // 比较大小
obj == 1         // 宽松相等
```

### 6.2 调用顺序：先 valueOf，后 toString

`hint = 'number'` 时：

1. 调用 `valueOf()`，如果返回**原始值**，就用它；
2. 否则调用 `toString()`，返回原始值就用它；
3. 两个都返回对象，抛 `TypeError`。

`Number(x)` 的规范定义见 [`§15.7.1.1 Number([value])`](http://es5.github.io/#x15.7.1.1)，它内部对对象先做 `ToPrimitive`，再做 `ToNumber`。

### 6.3 逐个拆开看结果

**`+[]` 为什么是 0？**

```js
[].valueOf()          // [] —— 还是对象，不算原始值
[].toString()         // '' —— 空字符串，是原始值
Number('')            // 0
```

**`+[5]` 为什么是 5？**

```js
[5].toString()        // '5'
Number('5')           // 5
```

**`+[1,2]` 为什么是 NaN？**

```js
[1,2].toString()      // '1,2'
Number('1,2')         // NaN —— 不是合法数字
```

**`+{}` 为什么是 NaN？**

```js
({}).toString()       // '[object Object]'
Number('[object Object]')   // NaN
```

**`+new Date()` 为什么是时间戳？**

日期是特例：数字提示下，`valueOf()` 返回时间戳（数字），所以直接命中：

```js
+new Date(0)          // 0
```

### 6.4 自定义 valueOf 会改变结果

```js
const obj = {
  valueOf() {
    return 42
  }
}

console.log(+obj)      // 42
console.log(obj + '')  // '42'
```

`valueOf` 返回了原始值 42，转换到此结束，`toString` 根本没被调用。

如果两个方法都写了：

```js
const obj = {
  toString() { return '7' },
  valueOf() { return 3 }
}

console.log(+obj)        // 3  —— 数字方向，valueOf 优先
console.log(String(obj)) // 7  —— 字符串方向，toString 优先
```

**同一个对象，转换方向不同，结果不同。** 这是理解类型转换最关键的一句。

如果两个方法都返回对象，就会报错：

```js
const bad = {
  valueOf() { return {} },
  toString() { return {} }
}

+bad
// TypeError: Cannot convert object to primitive value
```

---

## 七、隐式转换：四个高发场景

### 7.1 `+` 运算符

规则：**先让两边都走 ToPrimitive，只要有任意一边是字符串，就做拼接；否则做数学加法。**

```js
1 + '1'        // '11'  —— 一边是字符串，拼接
1 + true       // 2     —— 布尔转数字
null + 1       // 1     —— null 转 0
undefined + 1  // NaN   —— undefined 转 NaN
```

对象参与时：

```js
[] + {}        // '[object Object]'
[1] + [2]      // '12'
```

`[] + {}` 两边都是对象，都转成字符串：`'' + '[object Object]'`。

### 7.2 `==` 宽松相等

`==` 的规则比较长（[`§11.9.3`](http://es5.github.io/#x11.9.3)），记住这几条就够用：

| 比较 | 结果 | 原因 |
| --- | --- | --- |
| `'1' == 1` | `true` | 字符串转数字 |
| `null == undefined` | `true` | 特殊规定，两者只与彼此相等 |
| `null == 0` | `false` | `null` 不参与数字转换 |
| `undefined == 0` | `false` | 同上 |
| `NaN == NaN` | `false` | NaN 不等于任何值，包括自己 |
| `[] == false` | `true` | `[]` → `''` → `0`，`false` → `0` |
| `[] == 0` | `true` | 同上 |
| `[1] == 1` | `true` | `'1'` → `1` |
| `({}) == '[object Object]'` | `true` | 对象转字符串 |

### 7.3 关系比较 `<` `>`

比较时如果两边都是字符串，按字典序比；否则都转数字：

```js
'2' > '10'    // true  —— 字典序，'2' > '1'
2 > '10'      // false —— 转成数字比较
null >= 0     // true  —— null 转 0
null == 0     // false —— 但 == 是另一套规则
```

最后两行经常一起考：`null >= 0` 是 `true`，`null == 0` 却是 `false`。因为 `>=` 走的是数字比较，`==` 对 `null` 有特殊规定。

### 7.4 条件判断和逻辑运算

`if`、`&&`、`||`、`!` 都会调用 `ToBoolean`：

```js
if ([]) console.log('空数组是真值')     // 会打印
if ('') console.log('空字符串是假值')   // 不会打印
```

---

## 八、12 道自测题

**1. `Number('')` 和 `Number(' ')` 分别是？**
> 都是 `0`。空字符串和纯空格字符串都会转成 0。

**2. `Number(null)` 和 `Number(undefined)`？**
> `0` 和 `NaN`。

**3. `Boolean([])` 和 `Boolean('')`？**
> `true` 和 `false`。对象（包括空数组）都是真值。

**4. `String([])` 和 `String({})`？**
> `''` 和 `'[object Object]'`。

**5. `[] + {}` 是什么？**
> `'[object Object]'`。两边都转字符串，`'' + '[object Object]'`。

**6. `+[]`、`+[5]`、`+[1,2]` 分别是？**
> `0`、`5`、`NaN`。

**7. 为什么 `+{}` 是 `NaN`？**
> `{}` 转字符串得到 `'[object Object]'`，再转数字失败。

**8. `[] == false` 为什么是 true？**
> `[]` 转原始值得到 `''`，再转数字是 `0`；`false` 也是 `0`。

**9. `null == 0` 和 `null >= 0`？**
> `false` 和 `true`。两套不同的规则。

**10. `'5' - 2` 和 `'5' + 2`？**
> `3` 和 `'52'`。减号强制转数字，加号遇到字符串就拼接。

**11. 下面输出什么？**

```js
const obj = {
  valueOf() { return 1 },
  toString() { return '1' }
}
console.log(obj + 1)
console.log(String(obj))
```

> `2` 和 `'1'`。`+` 用 default（≈number）方向，先 `valueOf` 得到 1；`String` 用 string 方向，先 `toString`。

**12. 下面为什么能成立？**

```js
let i = 0
const a = { valueOf() { return ++i } }
console.log(a == 1 && a == 2 && a == 3)   // true
```

> 每次 `==` 都会重新对 `a` 做 `ToPrimitive`，`valueOf` 每次被调用都返回递增的 `i`，所以三次比较分别是 1、2、3。

---

## 九、三句话总结

1. **转换分四步**：`ToBoolean` 最简单（8 个假值）；`ToNumber` / `ToString` 处理原始类型；遇到对象先走 `ToPrimitive`。
2. **对象转原始值看 hint**：字符串方向 `toString` 优先，数字方向 `valueOf` 优先；拿到原始值立刻停，两个都失败就 `TypeError`。
3. **同一个对象，转换方向不同结果可能不同**：`String(obj)` 和 `+obj` 走的顺序相反——这就是"对象转字符串、转数字"这两个难点的全部秘密。

把这三句话记住，再遇到 `[] == false`、`+{}` 这种题，在纸上按顺序推一遍就行，不用背结果。
