function A(){
    return new Promise((resolve,reject)=>{
        setTimeout(()=>{
            console.log('A');
            resolve()
        },2000)
    })
}
function B(){
    return new Promise((resolve,reject)=>{
        setTimeout(()=>{
            console.log('B');
            resolve()
        },1000)
    })
}
function C(){
    console.log('C');
}

Promise.all([A(),B()]).then(C());//C在A和B完成后执行
Promise.race([A(),B()]).then(C());//C在A或B先完成时执行


function Person(name,age){
    // let obj={};
    // Person.call(obj);
    this.name=name;
    this.age=age;
    //obj.__proto__=Person.prototype;
    //return obj;
}
let p=new Person('张三',18);
console.log(p);

//函数有二义性，既可以作为构造函数，也可以作为普通函数
// new可以return一个对象
//现在class可以实现构造函数的功能
class Person{
    static sex='男';//静态属性  只有类可以访问，实例不能访问
    constructor(name,age){
        this.name=name;
        this.age=age;
    }
    sayName(){
        console.log(this.name);
    }
}
let p2=new Person('李四',20);
console.log(p2);
