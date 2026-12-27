//类型系统
// boolean\string\number\object\array\function\symbol\undefined\null\bigint

let a="hello"//string类型
let b=new String("hello")//String类型
// a=b 不行

let obj:Object
obj=true
obj={}
obj=1
obj=[]
obj='hi'
// obj=null

let obj2:{}
obj2={}
obj2=[1,2,3]
obj2='1'

let obj3:object
obj3={}
obj3=[1,2,3]
obj3=function(){
}
// obj3='123'

let s:'hello'
s='hello'
// s='hi'

let f:number|string
f=10
f='10'

let gender:'male'|'female'
gender='male'
gender='female'

let h:string&number

let j:{name:string}&{age:number}
j={name:'张三',age:18}

type Age=number|string

let age:Age=18

typeof age
// number

const k={x:0}
type TO=typeof k
// {x:number}