// 用户输入
const playerAction = process.argv[process.argv.length - 1]//avgv
// 电脑的输入
const arr = ['rock', 'scissor', 'paper']
const computerAction = arr[Math.floor(Math.random() * 3)]

if (playerAction === computerAction) {
  console.log('平局')
} else if (
  (playerAction === 'rock' && computerAction === 'scissor') ||
  (playerAction === 'scissor' && computerAction === 'paper') ||
  (playerAction === 'paper' && computerAction === 'rock')
) {
  console.log('你赢了');
} else {
  console.log('你输了');
}