// // 模块化
// const {add} = require('./add.js')   // {add: add}
// console.log(add(2, 3));


// import minus from './minus.js'

// console.log(minus(7, 2));

import {formateDate, minus} from './minus.js'

console.log(formateDate(new Date()));
console.log(minus(5, 1));