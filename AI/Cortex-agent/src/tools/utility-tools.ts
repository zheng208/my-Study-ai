import { jsonSchema } from "ai"

export const weatherTool = {
  description: '查询指定城市的天气信息',
  inputSchema: jsonSchema({
    type: 'object',
    properties: {
      city: { type: 'string', description: '城市名称，如：“北京”、“上海”等' }
    },
    required: ['city'],
    additionalProperties: false,
  }),
  execute: async ({ city }: { city: string }) => {
    // 假数据
    const mockWeather: Record<string, string> = {
      '北京': '晴，15-25摄氏度， 东南风 2级',
      '上海': '阴，10-20摄氏度， 东北风 1级',
      '广州': '多云，20-30摄氏度， 西南风 3级',
      '深圳': '晴，15-25摄氏度， 东南风 2级',
    }
    return mockWeather[city] || '未找到该城市的天气信息'
  }
}