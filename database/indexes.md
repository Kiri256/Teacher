# 建议索引

在云开发控制台 → 数据库 → 索引，为每个集合添加（单字段索引多数会自动建，复合索引需手建）：

## students
- teacherId + deletedAt + createdAt
- parentOpenIds + deletedAt

## packages
- teacherId + studentId + deletedAt
- teacherId + deletedAt + createdAt
- studentId + deletedAt + expireAt + createdAt

## lessons
- teacherId + deletedAt + startAt
- teacherId + status + deletedAt
- teacherId + templateId + startAt
- studentId + deletedAt + startAt
- makeupOfLessonId + deletedAt

## schedule_templates
- teacherId + deletedAt + weekday
- teacherId + studentId + deletedAt

## consume_logs
- lessonId + type
- studentId + createdAt

## bind_codes
- code + used + expireAt

## feedbacks
- teacherId + deletedAt + createdAt
- studentId + deletedAt + createdAt
- lessonId + deletedAt

## scores
- teacherId + studentId + deletedAt + examAt

## leave_requests
- teacherId + status + createdAt
- lessonId + status

## users
- openid + deletedAt
