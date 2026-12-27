// 元组
let tuple:[string,number,boolean]=['hello',10,true]
tuple=['hello',10,true]
// tuple=[10,'hello',true]
let arr:number[]=[1,2,3]

let arr2:number[]=[4,...arr]

console.log(arr2)
// [4,1,2,3]

type t=readonly [string,number,boolean]
