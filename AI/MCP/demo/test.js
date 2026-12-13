// function A() {
//     return new Promise((resolve, reject) => {
//         setTimeout(() => {
//             console.log('A')
//             resolve('A成功')
//         }, 1000)
//     })
// }
// function B(){
//     console.log('B')
// }

// A().then((res) => {
//     console.log('A成功', res)
//     B()
// }).catch((err) => {
//     console.log('A失败', err)
// })

// function foo() {
//     this.name='1'
// }
// const f=new foo()
// console.log(f.name)
//等价
class Foo {
    constructor() {
        this.name='1'
    }
    age(){
        return 18
    }
    get sex(){//get获取器
        return '男'
    }
}
const f=new Foo()
console.log(f.name)
