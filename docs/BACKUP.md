# Sao lưu và khôi phục

**Tình trạng ngày 28/12/2026: đã có công cụ và đã thử khôi phục bằng dữ liệu giả. Lịch tự động đã có từ 30/12/2026, bắt đầu chạy khi thầy thiết lập.** Gói miễn phí của Supabase không tự sao lưu. Người chịu trách nhiệm chạy và giữ bản sao: thầy Bằng.

## Cách 1: tự động mỗi đêm vào Google Drive

Thiết lập một lần ở **Quản trị, mục Sao lưu**: tạo khóa, cất tệp khóa mở, dán mã vào Google Apps Script. Mỗi đêm Apps Script lấy dữ liệu đã mã hóa từ Edge Function `sao-luu`, ghi vào Drive, đọc lại và so mã băm; chỉ khớp đủ mới ghi là thành công.

- **Có gì:** mọi bảng `public`, `private`, tài khoản đăng nhập, mọi ảnh. Không có mật khẩu, mã xác nhận, phiên đăng nhập, bảng `*_secrets`.
- **Bản trọn và bản ngày:** học liệu chép trọn mỗi tuần hoặc khi có thay đổi, các đêm khác chỉ chép phần của học sinh. Ảnh chép dần khoảng 20 MB một đêm, lần đầu mất khoảng 22 đêm.
- **Giữ:** 7 ngày gần nhất, bản trọn của 4 tuần và 6 tháng gần nhất. Bản cũ vào thùng rác của Drive.
- **Mất tệp khóa mở là không mở được bản sao.** Tạo khóa mới thì ảnh chép lại từ đầu.
- **Chưa kiểm tra được:** một đêm chạy thật từ Apps Script và khôi phục từ bản thật, vì khóa chỉ thầy tạo được. Đọc toàn bộ dữ liệu thật mất khoảng 18 giây (đo ngày 30/12/2026), giới hạn là 150 giây.

**Khôi phục:** tải thư mục từ Drive về, giải nén, tạo project trống như phần "Khôi phục" bên dưới, rồi:

```bash
npm run restore:drive -- --dir <thư mục> --key <tệp khóa mở>           # kiểm tra bản sao
npm run restore:drive -- --dir <thư mục> --key <tệp khóa mở> --apply   # ghi vào project trong .env.khoi-phuc
```

## Cách 2: chạy trên máy

### Cần chuẩn bị một lần

1. Một thư mục **ngoài kho mã**, tốt nhất là ổ cứng rời hoặc thư mục đồng bộ riêng của thầy. Mỗi bản khoảng 0,4 GB ở lần đầu, các lần sau chỉ thêm phần database và ảnh mới.
2. Máy có Node.js 22.9 trở lên và bộ lệnh PostgreSQL 17 (`pg_dump`, `psql`).
3. Tệp `.env` trên máy đó điền `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` (xem `.env.example`). Tệp này không bao giờ lên GitHub, không gửi qua chat.
4. `BACKUP_PASSPHRASE` ít nhất 20 ký tự, ghi lại ở **nơi khác** với bản sao. Mất mật khẩu này là không mở được bản sao.

## Chạy

```bash
npm run backup -- --dir <thư mục>            # chạy thử, chỉ đếm
npm run backup -- --dir <thư mục> --apply    # ghi bản mới
npm run backup -- --dir <thư mục> --check    # đọc lại bản mới nhất, dò tệp hỏng hoặc thiếu
```

Bản sao gồm: các bảng `public`, `private`, tài khoản đăng nhập, và mọi ảnh trong Storage. Mã hóa AES-256-GCM. Không gồm phiên đăng nhập, không gồm các bản chép cũ `backup_*`, không gồm cấu hình trên trang Supabase (đăng nhập Google, địa chỉ website): phải đặt lại bằng tay ở mục Authentication (nhà cung cấp Google, địa chỉ website được phép).

## Lịch và số bản giữ đề xuất

| Khi nào | Giữ |
|---|---|
| Mỗi tuần một lần khi có học sinh học; mỗi ngày trong tháng thi | 4 bản tuần gần nhất, 6 bản đầu tháng |
| Ngay trước mỗi migration hoặc lần nhập học liệu | Tới khi kiểm tra xong thay đổi |

Giữ ở hai nơi, một nơi không nối mạng thường xuyên. Chạy `--check` sau mỗi lần ghi. Công cụ không tự xóa bản cũ. Với lịch mỗi tuần, khi mất cả project có thể mất tối đa 7 ngày bài làm.

## Khôi phục

1. Tạo một Supabase project **trống**. Không khôi phục đè lên project đang chạy.
2. Chạy đủ các migration trong `supabase/migrations/`, đúng tới phiên bản ghi trong bản sao.
3. Điền `.env.khoi-phuc` (cùng tên khóa như `.env`, địa chỉ của project mới, đúng `BACKUP_PASSPHRASE` cũ). Công cụ chỉ đọc tệp này nên không ghi nhầm vào hệ thống đang chạy.
4. `npm run restore -- --dir <thư mục>` để kiểm tra, thêm `--apply` để ghi. Nơi nhận đã có dữ liệu thì công cụ dừng.
5. Đối chiếu: mở một đề có ảnh, một bài đang làm dở, một bài đã chấm, quyền và số lượt của một học sinh.
6. Đặt lại đăng nhập Google, ghi địa chỉ mới bằng `npm run configure`, đưa website lên. Học sinh phải đăng nhập lại.

## Lần thử ngày 28/12/2026 (dữ liệu giả, Supabase Local)

| Việc | Kết quả |
|---|---|
| Ghi bản đầu: 458.992 dòng, 82 bảng, 500 ảnh | 5 giây |
| Ghi bản thứ hai | 3 giây, 0 ảnh mới |
| Khôi phục vào database trống | 12 giây, số dòng khớp |
| Bài đang làm dở, bài đã chấm, sổ câu sai, quyền và số lượt, ảnh | Giống hệt bản gốc |
| Sai mật khẩu; nơi nhận đã có dữ liệu | Bị từ chối đúng |

Thời gian trên là đọc ghi trong cùng một máy. Với hệ thống thật có 12.662 ảnh qua Internet sẽ lâu hơn nhiều và chưa đo.
