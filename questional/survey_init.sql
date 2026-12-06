-- ============================================================
-- 生活小常识问卷初始化脚本
-- 适用：MySQL 8.0+
-- 内容：1 个问卷、20 道单选题、80 个选项
-- ============================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS survey_db
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE survey_db;

DROP TABLE IF EXISTS response_answers;
DROP TABLE IF EXISTS responses;
DROP TABLE IF EXISTS options;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS surveys;

CREATE TABLE surveys (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title         VARCHAR(200)    NOT NULL COMMENT '问卷标题',
  description   TEXT            NULL     COMMENT '问卷说明',
  status        TINYINT         NOT NULL DEFAULT 1 COMMENT '1=草稿 2=发布 3=关闭',
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='问卷表';

CREATE TABLE questions (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  survey_id     BIGINT UNSIGNED NOT NULL COMMENT '所属问卷',
  sort_order    INT             NOT NULL DEFAULT 0 COMMENT '题目顺序',
  type          TINYINT         NOT NULL DEFAULT 1 COMMENT '1=单选 2=多选 3=填空',
  title         VARCHAR(500)    NOT NULL COMMENT '题干',
  analysis      TEXT            NULL     COMMENT '答案解析',
  score         INT             NOT NULL DEFAULT 5 COMMENT '本题分值',
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_survey_sort (survey_id, sort_order),
  CONSTRAINT fk_questions_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='题目表';

CREATE TABLE options (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  question_id   BIGINT UNSIGNED NOT NULL COMMENT '所属题目',
  label         CHAR(1)         NOT NULL COMMENT '选项标识 A/B/C/D',
  content       VARCHAR(500)    NOT NULL COMMENT '选项内容',
  is_correct    TINYINT         NOT NULL DEFAULT 0 COMMENT '1=正确答案 0=错误',
  sort_order    INT             NOT NULL DEFAULT 0 COMMENT '选项顺序',
  KEY idx_question_sort (question_id, sort_order),
  CONSTRAINT fk_options_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='选项表';

CREATE TABLE responses (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  survey_id     BIGINT UNSIGNED NOT NULL COMMENT '所属问卷',
  respondent    VARCHAR(100)    NULL     COMMENT '答题人标识，可匿名',
  question_ids  JSON            NULL     COMMENT '本次抽中的题目ID数组，按展示顺序',
  total_score   INT             NOT NULL DEFAULT 0 COMMENT '本次得分',
  submitted_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_survey_time (survey_id, submitted_at),
  CONSTRAINT fk_responses_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='答卷表';

CREATE TABLE response_answers (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  response_id   BIGINT UNSIGNED NOT NULL COMMENT '所属答卷',
  question_id   BIGINT UNSIGNED NOT NULL COMMENT '题目',
  option_id     BIGINT UNSIGNED NULL     COMMENT '所选选项，填空题可为空',
  answer_text   VARCHAR(1000)   NULL     COMMENT '填空/补充答案',
  is_correct    TINYINT         NOT NULL DEFAULT 0 COMMENT '1=正确 0=错误',
  KEY idx_response_question (response_id, question_id),
  KEY idx_question_option (question_id, option_id),
  CONSTRAINT fk_ra_response FOREIGN KEY (response_id) REFERENCES responses(id) ON DELETE CASCADE,
  CONSTRAINT fk_ra_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ra_option FOREIGN KEY (option_id) REFERENCES options(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='答案明细表';

INSERT INTO surveys (id, title, description, status) VALUES
(1, '生活小常识问卷', '共20道单选题，每次随机抽取5题作答，每题20分，满分100分。', 2);

INSERT INTO questions (id, survey_id, sort_order, type, title, analysis, score) VALUES
(1,  1,  1, 1, '关于隔夜菜，下列说法正确的是？',
 '绿叶蔬菜隔夜后亚硝酸盐含量相对容易上升，建议当顿吃完；冰箱冷藏不能保证完全安全；反复加热会增加风险。', 20),
(2,  1,  2, 1, '炒菜时油锅突然起火，下列做法最正确的是？',
 '油锅起火不能用水浇，应盖锅盖隔绝空气并关闭火源。', 20),
(3,  1,  3, 1, '用流动水和洗手液洗手时，揉搓双手的时间建议至少为？',
 '一般建议揉搓双手至少20秒。', 20),
(4,  1,  4, 1, '家用电器着火时，首先应该做什么？',
 '电器着火首先要切断电源，不能直接用水扑救带电设备。', 20),
(5,  1,  5, 1, '不小心被开水烫伤后，第一时间应该怎么做？',
 '第一时间用流动冷水冲洗15–20分钟；不要涂牙膏酱油、不要直接冰敷、不要挑破水泡。', 20),
(6,  1,  6, 1, '关于冰箱存放食物，下列做法正确的是？',
 '生熟分开可避免交叉污染；热菜建议稍放凉后冷藏；冷冻室一般-18℃左右即可；冰箱门温度波动大，鸡蛋不宜长期放门架。', 20),
(7,  1,  7, 1, '室内发生火灾、楼道有浓烟时，下列做法最正确的是？',
 '火灾时不能乘电梯；湿毛巾捂口鼻、低姿撤离可减少烟气吸入；应尽快沿安全通道逃生并报警。', 20),
(8,  1,  8, 1, '发现有人触电，首先应该怎么做？',
 '直接用手拉会导致施救者也触电；应先切断电源或用干燥木棍等绝缘物挑开电线。', 20),
(9,  1,  9, 1, '关于日常饮水，下列说法正确的是？',
 '饮水应少量多次，不要等口渴才喝；一次大量饮水增加负担；含糖饮料不能完全代替白开水。', 20),
(10, 1, 10, 1, '怀疑吃了不洁食物后出现恶心、呕吐、腹泻，下列做法最合适的是？',
 '应停止食用可疑食物、及时就医，保留样本有助于查明原因；不要自行乱用抗生素。', 20),
(11, 1, 11, 1, '闻到家里有燃气泄漏的味道，首先应该怎么做？',
 '燃气泄漏时不能开关电器，避免产生火花；应关阀、开窗、到室外报警求助。', 20),
(12, 1, 12, 1, '发现有人中暑，下列做法最正确的是？',
 '中暑应迅速移到阴凉通风处、补充水分并物理降温；大量冰水可能刺激肠胃；剧烈运动加重危险。', 20),
(13, 1, 13, 1, '关于家庭药品存放，下列做法正确的是？',
 '药品应避光防潮、放在儿童拿不到的地方；过期药不应继续服用；不同药品混放容易误服。', 20),
(14, 1, 14, 1, '关于手机充电，下列做法最安全的是？',
 '使用正规充电器、避免过热和整夜充电可降低风险；枕头下散热差；破损数据线有短路和触电风险。', 20),
(15, 1, 15, 1, '发现有人溺水，下列做法最正确的是？',
 '不会游泳不要贸然下水；应呼救、报警并利用工具施救；从正面直接抱容易被溺水者抓住拖入水中。', 20),
(16, 1, 16, 1, '关于冷冻食物的解冻，下列做法最安全的是？',
 '冷藏室解冻或微波炉解冻后立即烹饪最安全；室温长时间解冻、热水浸泡容易滋生细菌；反复冻融影响品质和食品安全。', 20),
(17, 1, 17, 1, '乘坐电梯时电梯突然停运、被困轿厢，下列做法最正确的是？',
 '被困电梯应使用警铃、对讲或电话求助，等待专业救援；强行扒门、跳跃都非常危险。', 20),
(18, 1, 18, 1, '关于夏季防晒，下列说法正确的是？',
 '阴天紫外线仍存在；防晒霜会因出汗等失效，需补涂；防晒不分性别，正午应减少暴晒。', 20),
(19, 1, 19, 1, '流鼻血时，下列做法最正确的是？',
 '仰头会让血流入咽喉，可能呛咳；应稍前倾、捏鼻翼压迫止血；持续不止应就医。', 20),
(20, 1, 20, 1, '在室内遇到地震时，下列做法最正确的是？',
 '室内地震应就近躲避、护住头颈，避免靠近窗户和乘电梯；震后再有序撤离到安全地带。', 20);

INSERT INTO options (question_id, label, content, is_correct, sort_order) VALUES
(1, 'A', '所有隔夜菜都不能吃，必须直接倒掉', 0, 1),
(1, 'B', '绿叶蔬菜隔夜后亚硝酸盐含量可能升高，建议尽量当顿吃完', 1, 2),
(1, 'C', '只要放进冰箱，任何隔夜菜都完全安全', 0, 3),
(1, 'D', '隔夜菜重新加热一次后，再放凉可以反复加热多次', 0, 4),
(2, 'A', '立刻用水浇灭', 0, 1),
(2, 'B', '迅速盖上锅盖，关闭火源', 1, 2),
(2, 'C', '端起油锅往水池里倒', 0, 3),
(2, 'D', '用嘴吹灭', 0, 4),
(3, 'A', '3 秒', 0, 1),
(3, 'B', '5 秒', 0, 2),
(3, 'C', '20 秒', 1, 3),
(3, 'D', '2 分钟', 0, 4),
(4, 'A', '直接用水扑灭', 0, 1),
(4, 'B', '先切断电源，再用干粉灭火器或厚重衣物覆盖', 1, 2),
(4, 'C', '打开窗户让火自然熄灭', 0, 3),
(4, 'D', '用手拔掉插头后立即用水浇', 0, 4),
(5, 'A', '立刻涂抹牙膏或酱油', 0, 1),
(5, 'B', '用流动的冷水冲洗烫伤部位 15–20 分钟', 1, 2),
(5, 'C', '用冰块直接敷在伤口上', 0, 3),
(5, 'D', '马上挑破水泡', 0, 4),
(6, 'A', '热菜直接放进冰箱，不用放凉', 0, 1),
(6, 'B', '生熟食物分开存放，熟食加盖或密封', 1, 2),
(6, 'C', '冰箱温度越低越好，冷冻室调到 -30℃ 最安全', 0, 3),
(6, 'D', '鸡蛋应该放在冰箱门架上，方便取用', 0, 4),
(7, 'A', '乘坐电梯快速下楼', 0, 1),
(7, 'B', '用湿毛巾捂住口鼻，低姿沿安全通道撤离', 1, 2),
(7, 'C', '打开所有门窗通风', 0, 3),
(7, 'D', '躲在房间角落等待火自行熄灭', 0, 4),
(8, 'A', '直接用手把触电者拉开', 0, 1),
(8, 'B', '立即切断电源或用绝缘物挑开电线', 1, 2),
(8, 'C', '先给触电者喝水', 0, 3),
(8, 'D', '先拍照记录现场', 0, 4),
(9, 'A', '口渴了才需要喝水，不渴不用喝', 0, 1),
(9, 'B', '成年人每天应适量饮水，少量多次', 1, 2),
(9, 'C', '一次喝下大量水比少量多次更健康', 0, 3),
(9, 'D', '用饮料完全代替白开水没问题', 0, 4),
(10, 'A', '继续吃同样的食物观察一下', 0, 1),
(10, 'B', '停止食用可疑食物，及时就医并保留食物样本', 1, 2),
(10, 'C', '立刻大量服用抗生素', 0, 3),
(10, 'D', '多喝浓茶解毒', 0, 4),
(11, 'A', '立刻打开抽油烟机排气', 0, 1),
(11, 'B', '关闭燃气阀门，开窗通风，到室外打电话求助', 1, 2),
(11, 'C', '打开灯查看漏气位置', 0, 3),
(11, 'D', '用打火机检查是否真的漏气', 0, 4),
(12, 'A', '让患者继续待在太阳下休息', 0, 1),
(12, 'B', '迅速移到阴凉通风处，补充水分并降温', 1, 2),
(12, 'C', '给患者喝大量冰水', 0, 3),
(12, 'D', '让患者剧烈运动发汗', 0, 4),
(13, 'A', '所有药品都放在卫生间，方便取用', 0, 1),
(13, 'B', '药品放在儿童不易拿到的地方，注意避光防潮', 1, 2),
(13, 'C', '过期药品继续吃，只要没变色', 0, 3),
(13, 'D', '把不同药品混在一个瓶子里节省空间', 0, 4),
(14, 'A', '边充电边长时间玩游戏，手机发烫也不管', 0, 1),
(14, 'B', '使用正规充电器，避免整夜充电和过热环境', 1, 2),
(14, 'C', '充电时把手机放在枕头下', 0, 3),
(14, 'D', '用破损的数据线继续充电', 0, 4),
(15, 'A', '不会游泳也立刻跳下水救人', 0, 1),
(15, 'B', '大声呼救并拨打急救电话，利用救生圈、竹竿等工具施救', 1, 2),
(15, 'C', '从正面直接抱住溺水者', 0, 3),
(15, 'D', '等溺水者自己游回来', 0, 4),
(16, 'A', '放在室温下长时间自然解冻', 0, 1),
(16, 'B', '提前放入冰箱冷藏室解冻，或用微波炉解冻后立即烹饪', 1, 2),
(16, 'C', '用热水长时间浸泡解冻', 0, 3),
(16, 'D', '解冻后再次冷冻，反复多次', 0, 4),
(17, 'A', '强行扒开电梯门爬出去', 0, 1),
(17, 'B', '按下警铃或对讲求助，耐心等待救援', 1, 2),
(17, 'C', '在轿厢里跳跃试图让电梯恢复', 0, 3),
(17, 'D', '大声哭喊直到有人经过', 0, 4),
(18, 'A', '阴天不需要防晒', 0, 1),
(18, 'B', '外出可涂抹防晒霜、戴帽子遮阳，避免正午长时间暴晒', 1, 2),
(18, 'C', '防晒霜涂一次可以管一整天', 0, 3),
(18, 'D', '只有女性需要防晒', 0, 4),
(19, 'A', '仰头让血往回流', 0, 1),
(19, 'B', '身体稍前倾，用手指捏住鼻翼压迫止血', 1, 2),
(19, 'C', '用纸巾用力塞满鼻腔', 0, 3),
(19, 'D', '立刻躺下休息', 0, 4),
(20, 'A', '立刻乘电梯下楼', 0, 1),
(20, 'B', '躲在坚固桌子下或承重墙墙角，护住头颈，震后再撤离', 1, 2),
(20, 'C', '站在窗户边观察外面情况', 0, 3),
(20, 'D', '跳窗逃生', 0, 4);

SET FOREIGN_KEY_CHECKS = 1;