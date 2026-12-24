---
name: hala-my-contributions
description: Xem các đề xuất đã gửi lên Thư viện Hala của chính người dùng, trạng thái, nhận xét của admin và link để sửa. Dùng khi người dùng hỏi "đề xuất của tôi tới đâu rồi", "skill tôi gửi đã duyệt chưa", "admin nhận xét gì".
---

# Đề xuất của tôi

1. Gọi `library_list_my_contributions`. Người dùng chỉ hỏi một trạng thái thì truyền `status`.
2. Trả một bảng: Tên, Trạng thái, Nhận xét admin, Link. Đưa mục cần người dùng làm tiếp lên đầu.

| Trạng thái | Nghĩa | Việc tiếp theo |
| --- | --- | --- |
| `draft` | Chưa gửi | Mở link để gửi |
| `checking` | Đang kiểm tự động | Chờ vài giây |
| `blocked` | Kiểm tự động thấy lỗi | Sửa và gửi lại |
| `returned` | Admin trả về | Sửa theo nhận xét và gửi lại |
| `stale` | Mục đã có bản mới hơn | Mở link, cập nhật lên bản mới |
| `in_review` | Chờ admin | Chờ |
| `published` | Đã phát hành | Không |
| `rejected` | Bị từ chối | Đọc lý do |
| `withdrawn` | Đã rút | Không |

## Sửa và gửi lại

Đề xuất còn mở (`draft`, `blocked`, `returned`, `stale`) được sửa ở `link` trên hub: không có tool sửa đề xuất, và gửi đề xuất mới cho cùng mục sẽ báo `proposal_open`. Giúp người dùng soạn bản sửa ở máy theo nhận xét, rồi đưa `link` để họ dán hoặc tải lên và bấm gửi lại.
