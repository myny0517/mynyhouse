// Case 1: the convenience-store receipt. Rules: FRE 103(a), 611(c), 801(c)/802, 401/402 (see docs/flagship/objection.md).
// Each question: text, trigger (index of the first character where the question goes wrong; null when proper),
// answer: the correct call, why: the one-line rule shown afterwards, reply: what the witness says if it stands.

export const REASONS = {
  leading: { key: '1', name: '诱导提问', hint: '问题里已经给了答案', rule: 'FRE 611(c)' },
  hearsay: { key: '2', name: '传闻证据', hint: '转述别人在庭外说的话', rule: 'FRE 801(c)、802' },
  relevance: { key: '3', name: '与本案无关', hint: '扯到不相干的事', rule: 'FRE 401、402' },
  speculation: { key: '4', name: '没亲眼见', hint: '证人只能说亲眼看见、亲耳听见的事', rule: 'FRE 602' },
};

export const CASE = {
  title: '便利店的那张小票',
  pitch: '深夜便利店的收银机少了 300 块。店员小何说是常来买烟的阿杰拿的。你是阿杰的律师。',
  acts: [
    {
      id: 'direct',
      exam: 'direct',
      title: '第一幕 · 检察官询问她的证人',
      examiner: 'prosecutor',
      witness: 'clerk',
      rule: '对方在问<b>自己的证人</b>：不许把答案塞进问题里（FRE 611(c)）。',
      questions: [
        { text: '请说说你在哪里工作。', answer: 'pass', why: '普通的开场问题，没有毛病，放过就对了。', reply: '我在路口那家便利店上夜班。', tutorial: true },
        { text: '那天晚上十一点左右，你在店里做什么？', answer: 'pass', why: '开放式提问，让证人自己说，合规。', reply: '在理货，顺便看着收银台。' },
        { text: '你是不是亲眼看见被告把钱塞进了口袋？', trigger: 1, answer: 'leading', why: '「是不是亲眼看见……」把答案放进了问题里。主询问不许诱导。', reply: '……是，我看见了。' },
        { text: '你的同事阿梅后来跟你说了什么？', trigger: 8, answer: 'hearsay', why: '阿梅不在庭上，她说的话被拿来证明事情是真的，这是传闻。', reply: '阿梅说她早就觉得阿杰手脚不干净。' },
        { text: '被告上中学的时候成绩怎么样？', trigger: 2, answer: 'relevance', why: '中学成绩和那晚少了的钱没有关系。', reply: '听说不太好……' },
        { text: '收银机里一共少了多少钱？', answer: 'pass', why: '直接问事实，合规。', reply: '对账的时候少了 300 块。' },
        { text: '被告当时穿的就是一件黑外套，对吧？', trigger: 14, answer: 'leading', why: '「对吧？」等于替证人回答了。主询问不许诱导。', reply: '对，黑外套。' },
        { text: '店长第二天跟你说监控里拍到了什么？', trigger: 5, answer: 'hearsay', why: '店长在庭外说的话，拿来证明监控内容，这是传闻。监控本身要另外拿出来。', reply: '店长说拍到阿杰把手伸进了收银台。' },
        { text: '你平时喜欢吃店里的关东煮吗？', trigger: 3, answer: 'relevance', why: '关东煮和案子无关。', reply: '喜欢……萝卜最好吃。' },
        { text: '你看清那个人的脸了吗？', answer: 'pass', why: '这是合规的开放式问题，而且答案对你有利，别反对。', reply: '灯有点暗……其实没完全看清。', good: true },
      ],
    },
    {
      id: 'cross',
      exam: 'cross',
      title: '第二幕 · 检察官盘问你方证人',
      examiner: 'prosecutor',
      witness: 'coworker',
      rule: '现在对方在盘问<b>你方的证人</b>：诱导是允许的（FRE 611(c)(1)），只盯传闻和无关。',
      questions: [
        { text: '你和被告是好朋友，对吧？', answer: 'pass', why: '交叉询问可以诱导，这句合规。', reply: '是，我们一起上班五年了。', tutorial: true },
        { text: '你那天晚上其实不在便利店，是不是？', answer: 'pass', why: '交叉询问可以问「是不是」，合规。', reply: '……我不在。' },
        { text: '被告的女朋友跟你说过他那阵子很缺钱，对不对？', trigger: 6, answer: 'hearsay', why: '诱导可以，但女朋友在庭外说的话仍然是传闻。', reply: '她……是这么说过。' },
        { text: '你家养了几只猫？', trigger: 1, answer: 'relevance', why: '猫和案子无关。', reply: '三只。' },
        { text: '你只是听说他那晚在家，并没有亲眼看见，对吧？', answer: 'pass', why: '交叉询问可以诱导，问的也是案情，合规。', reply: '……对，是他告诉我的。' },
        { text: '你最近是不是在找新工作？', trigger: 6, answer: 'relevance', why: '找不找工作和那晚的事无关。', reply: '在看看机会。' },
        { text: '邻居跟你说听见被告半夜出了门，你知道吧？', trigger: 2, answer: 'hearsay', why: '邻居在庭外说的话被拿来证明阿杰出门了，这是传闻。', reply: '邻居确实这么说。' },
        { text: '你们在同一家工厂上班，对吗？', answer: 'pass', why: '交叉询问的诱导问题，合规。', reply: '对，同一个车间。' },
      ],
    },
    {
      id: 'manager',
      exam: 'direct',
      title: '第三幕 · 检察官询问店长',
      examiner: 'prosecutor',
      witness: 'manager',
      unlock: 'speculation',
      rule: '主询问不许诱导；证人只能说<b>亲眼看见、亲耳听见</b>的事（FRE 602）。新理由：<b>4 没亲眼见</b>。',
      questions: [
        { text: '请介绍一下你自己。', answer: 'pass', why: '开场问题，合规。', reply: '我姓刘，是这家便利店的店长。', tutorial: true },
        { text: '你在这家店当店长多久了？', answer: 'pass', why: '问证人自己的经历，合规。', reply: '六年了。' },
        { text: '那天晚上你在店里吗？', answer: 'pass', why: '开放式问题，而且答案对你有利：他不在场。', reply: '不在，我第二天早上才到。', good: true },
        { text: '你觉得被告那天晚上为什么要拿钱？', trigger: 1, answer: 'speculation', why: '店长不在场，也不可能知道别人心里怎么想，只能是猜。', reply: '估计是欠了谁的钱吧。' },
        { text: '第二天早上你清点收银机，少了多少？', answer: 'pass', why: '他亲手清点的，属于亲身知识，合规。', reply: '少了 300 块。' },
        { text: '你调出监控之后看到了什么？', answer: 'pass', why: '他亲眼看了监控，可以说看到的内容。答案还对你有利。', reply: '画面很糊，只看到一个穿深色衣服的人。', good: true },
        { text: '小何跟你说她看见了谁？', trigger: 2, answer: 'hearsay', why: '小何在庭外说的话，被拿来证明她看见的是谁，这是传闻。', reply: '她说看见的是阿杰。' },
        { text: '被告平时就爱占小便宜，对不对？', trigger: 11, answer: 'leading', why: '「对不对？」把答案塞进了问题。主询问不许诱导。', reply: '对。' },
        { text: '你们店的会员积分怎么算？', trigger: 4, answer: 'relevance', why: '会员积分和那晚少的钱没有关系。', reply: '消费一块钱积一分。' },
        { text: '你猜那晚收银的时候小何有没有走神？', trigger: 1, answer: 'speculation', why: '店长不在场，只能猜。证人不能就没有亲身知识的事作证。', reply: '她应该一直盯着吧。' },
        { text: '监控里那个人，一定就是被告吧？', trigger: 7, answer: 'leading', why: '「一定就是……吧」替证人下了结论。主询问不许诱导。', reply: '……应该是。' },
        { text: '你后来报警了吗？', answer: 'pass', why: '问他自己做了什么，合规。', reply: '报了，当天中午就报了。' },
      ],
    },
  ],
};

export const PEOPLE = {
  prosecutor: '检察官 · 宋岚',
  clerk: '证人 · 便利店店员 小何',
  coworker: '证人 · 被告同事 王姐',
  manager: '证人 · 店长 老刘',
  judge: '法官 · 老周',
  player: '你 · 辩护律师 林一',
};

// gallery chat lines per event (the trial is "streamed"; viewers shout along)
export const CHAT = {
  waiting: ['盯住盯住', '这句有问题吗？', '先别急', '检察官要出招了'],
  hot: ['快按！', '有问题！', '这都能问？', '律师醒醒', '就是现在！', '嗯？？'],
  falseAlarm: ['快按！', '有问题吧？', '反对反对！'],
  sustained: ['漂亮！！！', '就是这个！', '检察官脸都绿了 哈哈', '律师牛', '666', '我就说'],
  perfect: ['卡点完美！', '这反应速度', '神了'],
  overruled: ['啊这……', '理由选错了！', '法官不高兴了', '别乱喊啊'],
  missed: ['刚才那句该反对的！', '放过去了……', '陪审团信了', '可惜'],
  passed: ['稳', '这句没毛病', '沉住气，好'],
};
