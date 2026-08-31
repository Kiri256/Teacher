# 数据约定（只增不改义）

当前 `schemaVersion = 1`。旧字段不改名、不换含义。以后备忘、沟通、机构用新集合或填写预留的 `orgId`，不改现有账。

每条业务数据都带：

| 字段 | 含义 |
| --- | --- |
| teacherId | 所属老师 openid，隔离账本 |
| schemaVersion | 现为 1 |
| orgId | 预留，现为空字符串 |
| createdAt / updatedAt | 毫秒时间戳 |
| deletedAt | 软删，未删为 null |

## 集合

- `users`：openid、roles 数组（`teacher` / `parent` 可兼）、nickname、subscribe
- `students`：姓名、年级、科目、parentPhone、unitPrice（默认课时单价）、parentOpenIds、remaining（冗余当前剩余）、预留 coTeacherIds
- `packages`：totalCount、remaining、unit 固定 `count`、unitPrice、expireAt
- `lessons`：status = pending / done / leave / cancelled / makeup_pending；templateId、makeupOfLessonId
- `schedule_templates`：weekday 1–7（周一到周日）、time、durationMin、consumeCount、enabled
- `consume_logs`：type = deduct / rollback
- `bind_codes`：6 位、24 小时
- `feedbacks`：content / homework / nextPlan，独立表
- `scores`：studentId / examType / score / examAt，学生考试成绩记录
- `leave_requests`：pending / approved / rejected

## 云函数返回

统一 `{ ok, code, message, data, schemaVersion }`。

`remaining` 永远表示次数。剩余以流水重算，不手改。

## 不做预埋

不预埋空的备忘页、沟通页、支付、IM。
