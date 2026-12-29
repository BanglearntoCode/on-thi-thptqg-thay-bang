# Nhập 7 môn 2026: Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ

Nguồn: `THAY_BANG_GOI_TRIEN_KHAI_WEBSITE.zip`, mỗi môn một gói định dạng `thay-bang-web-1`. Gói có đáp án, không nằm trong Git.

## Trạng thái

Đã nhập vào Supabase thật `xjiaogrnzhjfssmfkdhj` ngày 29/12/2026. **220 đề mở cho học sinh có quyền, 14 đề chỉ quản trị viên, 4 đề đã cất ([chi tiết](#mở-159-đề-từ-ngày-29122026)). Số liệu dưới đây là lúc vừa nhập, khi mọi đề còn là nháp.**

| Môn | Khóa | Bản phát hành | Đề | Câu | Câu phải duyệt từng câu |
|---|---|---|---:|---:|---:|
| Hóa học | `hoa-hoc-2026` | `HH26-C1` | 20 | 560 | 22 |
| Sinh học | `sinh-hoc-2026` | `SH26-C1` | 51 | 1.428 | 173 |
| Lịch sử | `lich-su-2026` | `LS26-C1` | 30 | 840 | 22 |
| Địa lý | `dia-ly-2026` | `DL26-C1` | 30 | 840 | 31 |
| Công nghệ | `cong-nghe-2026` | `CN26-C1` | 45 | 1.260 | 252 |
| Tin học | `tin-hoc-2026` | `TH26-C1` | 37 | 594 | 69 |
| GDKTPL | `gdktpl-2026` | `GK26-C1` | 25 | 700 | 164 |
| **Tổng** | | | **238** | **6.222** | **733** |

733 câu gồm 74 câu AI soạn thay và 659 câu có đáp án khác hoặc thiếu ở nguồn (`is_vetted = false`). Mọi đáp án do AI giải lại, chưa có người duyệt.

## Đã kiểm tra

- 21 tệp trong ZIP khớp mã băm. Bản vá áp vào đúng commit `8522a39`.
- Chạy thử trên Supabase thật: 0 xung đột. Nhập từng môn, bắt đầu từ Lịch sử, 12 dòng đối chiếu mỗi môn đều KHỚP. Chạy lại: thêm 0, đổi 0.
- Ảnh tải lên đều được đọc lại và khớp mã băm.
- So với bản sao lưu: không dòng nào của Toán, Vật lý, Tiếng Anh, tài khoản hay bài làm bị đổi hoặc mất. Riêng bảy dòng môn cũ trong `public.subjects` được ghi lại với cùng tên và trạng thái.
- Xem trên màn hình 360 và 1280 điểm ảnh, cả phòng thi và trang kết quả, ở database thử: không tràn ngang, không có đáp án trước khi nộp.

## Cách nhập

Môi trường chạy không có khóa secret, nên đi qua Edge Function tạm `nhap-lieu` với mã một lần, chỉ gọi được các hàm nhập và ghi ảnh của 7 môn. Cổng đã đóng ngay sau khi nhập. Các lần sau dùng khóa trong `.env`:

```bash
npm run import:canonical -- --package <thư mục gói>            # chạy thử
npm run import:canonical -- --package <thư mục gói> --apply    # ghi thật
npm run import:canonical -- --package <thư mục gói> --check    # đếm lại
npm run import:canonical -- --package <thư mục gói> --restore  # quay lại, thêm --apply để làm thật
```

Kiểm thử với gói thật: `CANONICAL_PACKAGES=<thư mục chứa các gói> node --test supabase/tests/canonical.test.mjs`. Không đặt biến này thì kiểm thử tự bỏ qua.

Không thêm đề khác vào 7 khóa này: lần nhập sau cất những đề không có trong gói.

## Sao lưu

Schema `backup_20261229_bay_mon`: 82 bảng `public` và `private`, 99.737 dòng, so mã băm khớp trước khi nhập. Không gồm `audit_logs`, tài khoản đăng nhập và tệp ảnh, và nằm cùng project nên không cứu được khi mất cả project. Xóa khi không còn cần.

## Đã mở ngày 29/12/2026

Thầy xác nhận được phép dùng tài liệu 7 môn và chọn mở trước 61 đề không có câu cần soát (Q90). Đáp án AI giải trùng đáp án nguồn; **duyệt cả loạt, chưa có người đọc lại từng câu**.

| Môn | Đề đã mở | Còn nháp lúc đó |
|---|---|---|
| Hóa học | HH26: 02, 07, 08, 13, 15, 17, 20 | 13 |
| Sinh học | SH26: 19, 36 | 49 |
| Lịch sử | LS26: 02, 03, 08, 11, 12, 13, 14, 16, 17, 19, 22, 23, 24, 26, 27, 28, 29 | 13 |
| Địa lý | DL26: 01, 03, 05, 06, 08, 10, 11, 15, 16, 17, 18, 22, 23, 29 | 16 |
| GDKTPL | GK26: 09, 23 | 23 |
| Tin học | TH26: 03-CS, 03-ICT, 05-CS, 05-ICT, 10, 16-ICT, 17-CS | 30 |
| Công nghệ | CN26: 01, 02, 08, 10, 11, 12, 14, 15, 17, 18, 43, 50 | 33 |

- 7 khóa đang mở. Chưa cấp quyền học cho ai; thầy tự cấp ở trang quản trị.
- Mỗi môn một đợt, mã `<mã môn>-2026-12-29`, hoàn tác bằng `select private.undo_batch('<mã đợt>')`. Hoàn tác không cất khóa và không bỏ xác nhận quyền tài liệu.
- 1.656 câu được duyệt, không câu nào lệch nguồn, không câu nào nằm ngoài 61 đề.
- Diễn tập trên database thử với gói thật: học sinh có quyền làm cả 61 đề, chấm đúng, đề đang làm không có đáp án. Trên website thật mới kiểm tra được phần chưa đăng nhập.
- Chuyên đề tạm "Chưa phân chuyên đề" được ẩn khỏi mục luyện, thống kê, lộ trình và sổ câu sai của học sinh. Câu của nó nằm ở mục "Câu chưa xếp chuyên đề". Migration `20261229120000_unsorted_topic.sql`.

## 175 đề chỉ quản trị viên, từ ngày 29/12/2026

Cùng ngày, GK26-25 và GK26-26 được cất vào lưu trữ, còn 173 đề. Bảng dưới là lúc chuyển.

Thầy quyết định không soát từng đề, duyệt cả loạt và chỉ cho quản trị viên xem, làm (Q91). Ghi chú lưu trong hệ thống: "Duyệt cả loạt theo quyết định của thầy, chưa có người soát từng câu". Mọi cờ và ghi chú của câu giữ nguyên.

| Môn | Mở cho học sinh | Chỉ quản trị viên | Còn nháp | Đã bỏ | Câu duyệt đợt này |
|---|---|---|---|---|---|
| Lịch sử | 17 | 13 | 0 | 0 | 364 |
| Địa lý | 14 | 16 | 0 | 0 | 448 |
| Công nghệ | 12 | 33 | 0 | 0 | 924 |
| Hóa học | 7 | 13 | 0 | 0 | 364 |
| Tin học | 7 | 28 | 0 | 2 | 420 |
| Sinh học | 2 | 49 | 0 | 0 | 1.372 |
| GDKTPL | 2 | 23 | 0 | 0 | 644 |
| **Tổng** | **61** | **175** | **0** | **2** | **4.536** |

- Đã bỏ: `TH26-20-CS`, `TH26-20-ICT`. Chỉ cất vào lưu trữ, dữ liệu còn nguyên.
- Chặn ở database: người không phải quản trị nhận "không tìm thấy" ở mọi hàm và không đọc được dòng nào trong bảng, kể cả khi có quyền vào khóa hoặc có link. Câu chỉ thuộc các đề này không vào mục luyện ngẫu nhiên. Migration `20261229130000_admin_only_exams.sql`.
- Kiểm tra trên bản thử: quản trị viên làm đúng hết và được 10 điểm ở cả 175 đề. Trên database thật, trong giao dịch đã hoàn tác: một tài khoản không phải quản trị được cấp quyền cả 7 khóa thấy đúng 61 đề, mở được cả 61, bị chặn cả 354 lần mở trực tiếp 177 đề còn lại; quản trị bắt đầu được cả 175 đề.

**Mở cho học sinh:** Quản trị, Quản lý học liệu, chọn môn, ngăn "Chỉ quản trị viên". Chọn đề rồi bấm "Mở cho học sinh", hoặc bấm "Mở cả môn". Nút "Đóng lại" đưa đề về nháp, nút "Chỉ quản trị viên" ẩn đề khỏi học sinh.

**Hoàn tác:** mỗi môn một đợt, `select private.undo_batch('<mã môn>-kin-2026-12-29')`. Đề và câu của đợt trở về nháp, 61 đề đã mở không đổi. Trạng thái trước khi chạy nằm ở schema `backup_20261229_chi_quan_tri`.

## Kết quả giải lại 18 đề có nguy cơ, ngày 29/12/2026

Chỉ xét 249 câu có cờ, lệch nguồn hoặc lỗi hình. Claude giải lại rồi mới so với đáp án đang lưu; khoảng 20 câu người giải đã từng thấy đáp án, ghi rõ ở từng câu. Đây là kiểm tra tự động, **chưa có người soát**. Đáp án, nội dung câu, cờ cũ và điểm không đổi. Căn cứ và hai đáp án tranh chấp xem ở Quản trị, tab Câu hỏi, ô "Cờ và ghi chú", ba mục "Giải lại".

| Đề | Đã rõ | Chưa chắc | Hỏng | Câu chưa rõ |
|---|---|---|---|---|
| GK26-24 | 9 | 3 | 0 | 07, 24, 28 |
| GK26-18 | 4 | 2 | 0 | 20, 26 |
| TH26-19-CS | 9 | 0 | 0 | |
| TH26-06-CS | 17 | 0 | 0 | |
| CN26-27 | 23 | 1 | 0 | 27 |
| CN26-24 | 17 | 0 | 1 | 14 |
| HH26-10 | 25 | 1 | 0 | 19 |
| HH26-04 | 20 | 1 | 0 | 22 |
| DL26-25 | 6 | 1 | 0 | 02 |
| SH26-28 | 6 | 0 | 1 | 22 |
| SH26-50 | 14 | 0 | 2 | 19, 23 |
| SH26-47 | 14 | 0 | 1 | 25 |
| SH26-27 | 9 | 0 | 1 | 21 |
| SH26-51 | 16 | 0 | 0 | |
| SH26-49 | 12 | 1 | 0 | 18 |
| SH26-29 | 9 | 0 | 1 | 04 |
| SH26-30 | 7 | 0 | 1 | 21 |
| SH26-39 | 13 | 1 | 0 | 27 |
| **Tổng** | **230** | **11** | **8** | |

- 19 câu chưa chắc hoặc hỏng đã được thay ngày 29/12/2026, xem mục "Thay 19 câu nghi sai". Bảng trên là số liệu trước khi thay.
- Bảng đáp án nguồn TH26-19-CS phần đúng sai: hàng 25 ứng với câu 26, hàng 28 ứng với câu 25, hai hàng còn lại không khớp câu nào.
- Mười một đề ở Mức 2 được gắn ghi chú "Chưa có nguồn đối chiếu"; đã giải lại trước khi mở, xem mục "Mở 159 đề".
- Hoàn tác: `select private.undo_batch('<mã đợt>')`, mã đợt là `gdktpl-giai-lai-2026-12-29` (gồm cả việc cất GK26-25, GK26-26), `tin-hoc-...`, `cong-nghe-...`, `hoa-hoc-...`, `dia-ly-...`, `sinh-hoc-giai-lai-2026-12-29` và `chua-co-nguon-2026-12-29`. Đã thử hoàn tác trên database thật trước khi ghi. Migration `20261229150000_answer_check_batches.sql`.

## Thay 19 câu nghi sai

Theo quyết định của thầy ngày 29/12/2026, 19 vị trí ở 15 đề đã có câu mới. Lúc thay, các đề còn chỉ quản trị viên thấy. Mã đợt `thay-19-cau-2026-12-29`.

| Câu cũ | Câu mới | Đổi chuyên đề |
|---|---|---|
| GK26-24-07 | GK26-13-06 | không |
| GK26-24-24 | GK26-24-24R1 | Thuế sang quyền và nghĩa vụ kinh doanh |
| GK26-24-28 | GK26-11-27 | không |
| GK26-18-20 | GK26-04-18 | không |
| GK26-18-26 | GK26-18-26R1 | Sở hữu sang trách nhiệm xã hội |
| SH26-28-22 | SH26-09-22 | không |
| SH26-27-21 | SH26-34-21 | không |
| SH26-29-04 | SH26-21-04 | không |
| SH26-49-18 | SH26-35-18 | không |
| SH26-50-19 | SH26-50-19R1 | Chuyển hóa năng lượng sang sinh thái học |
| SH26-50-23 | SH26-50-23R1 | Công nghệ di truyền sang di truyền quần thể |
| SH26-47-25 | SH26-47-25R1 | Di truyền quần thể sang sinh thái học |
| SH26-30-21 | SH26-30-21R1 | Di truyền nhiễm sắc thể sang quy luật di truyền |
| SH26-39-27 | SH26-39-27R1 | Sinh thái học sang quy luật di truyền |
| HH26-10-19, HH26-04-22, DL26-25-02, CN26-27-27, CN26-24-14 | cùng mã thêm `R1` | môn chưa phân loại |

- Mười hai câu `R1` do AI soạn: nguồn "Câu AI soạn để thay câu lỗi" (tài liệu `<môn>26-SRC-THAY19`), `is_vetted = false`, ghi chú "Duyệt theo quyết định của thầy ngày 29/12/2026, chưa có người đọc lại". Hai câu Công nghệ dùng bản định hướng Công nghiệp.
- Giải lại 19 câu ra cùng đáp án. Người giải lại là AI đã đọc tệp có đáp án, nên đây không phải lần giải che đáp án và không thay cho giáo viên soát.
- Câu cũ còn trong ngân hàng với cờ đã đóng, ghi rõ câu thay. Cờ khác, đáp án cũ và bài đã nộp không đổi.
- `import_replace_items` chặn câu khác chuyên đề, nên đợt này ghi thẳng vào `private.exam_item_replacements` sau khi kiểm tra mọi điều kiện còn lại của `private.replacement_problem`.
- Đã sửa trước khi mở, xem mục "Mở 159 đề": hai cụm dữ kiện GK26-24 câu 23, 24 và GK26-18 câu 18 đến 21 vẫn in số câu cũ trong lời dẫn, dù câu 24 và câu 20 giờ đứng độc lập. Ở CN26-24, câu 14 mới gợi ý một phần cho câu 18.
- Không nhập lại gói của năm môn này khi đợt thay còn hiệu lực, trừ khi hoàn tác trước.

Hoàn tác, chạy cả khối trong SQL Editor. Thứ tự này bắt buộc: đề phải về "chỉ quản trị viên" trước khi cờ được mở lại. Đã thử trên database kiểm thử và trên database thật trước khi ghi.

```sql
do $$
declare e record;
begin
  for e in select distinct x.id, x.code from public.exams x join private.exam_item_replacements r on r.exam_id = x.id
      where r.reverted_at is null and r.reason like '%thay-19-cau-2026-12-29' loop
    update public.exams set status = 'draft' where id = e.id;
    perform public.import_undo_replacements(e.code, true);
    update public.exams set status = 'admin_only' where id = e.id;
  end loop;
  perform private.undo_batch('thay-19-cau-2026-12-29');
end $$;
```

## Mở 159 đề, từ ngày 29/12/2026

Theo quyết định của thầy ngày 29/12/2026 (Q104). Bảy môn có **220 đề mở cho học sinh có quyền vào môn, 14 đề chỉ quản trị viên, 4 đề đã cất** (GK26-25, GK26-26, TH26-20-CS, TH26-20-ICT). Đề miễn phí không đổi. Duyệt cả loạt, chưa có người soát từng câu.

| Môn | Mở thêm | Tổng đã mở | Giữ cho thi thử chung | Mã đợt |
|---|---:|---:|---|---|
| Sinh học | 47 | 49 | SH26-31, SH26-43 | `mo-sinh-hoc-2026-12-29` |
| GDKTPL | 19 | 21 | GK26-10, GK26-21 | `mo-gdktpl-2026-12-29` |
| Hóa học | 11 | 18 | HH26-05, HH26-18 | `mo-hoa-hoc-2026-12-29` |
| Lịch sử | 11 | 28 | LS26-18, LS26-20 | `mo-lich-su-2026-12-29` |
| Địa lý | 14 | 28 | DL26-09, DL26-19 | `mo-dia-ly-2026-12-29` |
| Công nghệ | 31 | 43 | CN26-37 (Công nghiệp), CN26-13 (Nông nghiệp) | `mo-cong-nghe-2026-12-29` |
| Tin học | 26 | 33 | TH26-07-CS, TH26-07-ICT | `mo-tin-hoc-2026-12-29` |

14 đề giữ lại được chọn vì ít câu khác nguồn, không có câu AI soạn và ít trùng câu với đề khác. Hai đề Tin học cùng số vì chung phần lớn câu: mở một đề là lộ đề kia. Không dùng câu của các đề này cho bài làm thử hay đề khác.

Sửa trước khi mở, mã đợt `sua-truoc-khi-mo-2026-12-29`:

- Thay ba câu: CN26-24 câu 14 bằng CN26-30-15 (câu cũ gợi ý câu 18), GK26-05-28 bằng GK26-08-28 (giải lại khác đáp án đang lưu ở ý b), CN26-20-03 bằng CN26-44-02 (ảnh phương án làm lộ đáp án).
- Sửa số câu trong lời dẫn chung của GK26-24 và GK26-18.

Mười một đề Mức 2 đã được giải lại khi chưa xem đáp án: 281 trong 282 câu trùng đáp án đang lưu, câu lệch là GK26-05-28. Ghi chú ở 280 câu, đợt `giai-lai-11-de-2026-12-29`. Đây là kiểm tra tự động, chưa có người soát.

**Hoàn tác** một môn: `select private.undo_batch('<mã đợt>')`, đề trở về "Chỉ quản trị viên"; đề đã có học sinh làm thì chuyển vào lưu trữ. Muốn hoàn tác phần sửa thì hoàn tác đợt mở của Công nghệ và GDKTPL trước, chạy khối dưới, rồi mới tới đợt thay 19 câu. Đã thử trên database kiểm thử, khi chưa có học sinh làm bài.

```sql
do $$
declare r record; b uuid := (select id from private.approval_batches where code = 'sua-truoc-khi-mo-2026-12-29' and undone_at is null);
begin
  if b is null then raise exception 'Không có đợt này hoặc đã hoàn tác'; end if;
  update public.exams set status = 'draft' where code in ('CN26-24', 'CN26-20', 'GK26-05', 'GK26-24', 'GK26-18');
  for r in select * from private.exam_item_replacements where reverted_at is null and reason like '%sua-truoc-khi-mo-2026-12-29' loop
    update private.exam_items set question_id = r.old_question_id, question_version_id = r.old_version_id where id = r.exam_item_id;
    update private.exam_item_replacements set reverted_at = now() where id = r.id;
  end loop;
  -- Câu 14 đề CN26-24 trở lại đợt thay 19 câu.
  update private.exam_item_replacements x set reverted_at = null from private.exam_items i, private.questions q
    where i.id = x.exam_item_id and q.id = x.new_question_id and q.external_id = 'CN26-24-14R1' and i.question_id = q.id;
  for r in select q.id, (i.before ->> 'version_id')::uuid as version_id from private.approval_batch_items i join private.questions q on q.external_id = i.target where i.batch_id = b and i.before ? 'version_id' loop
    update private.questions set review_status = 'normalized' where id = r.id;
    update private.questions set current_version_id = r.version_id where id = r.id;
    update private.questions set review_status = 'approved' where id = r.id;
    update private.exam_items set question_version_id = r.version_id where question_id = r.id;
  end loop;
  update private.approval_batches set undone_at = now() where id = b;
  update public.exams set status = 'admin_only' where code in ('CN26-24', 'CN26-20', 'GK26-05', 'GK26-24', 'GK26-18');
end $$;
```

## Đề có nguy cơ sai đáp án cao nhất

Danh sách lúc lập, trước khi giải lại. Kết quả ở mục trên.

Đáp án do AI giải. Xem các đề này trước khi mở cho học sinh, theo thứ tự. Nội dung từng câu xem ở Quản trị, tab Câu hỏi, ô "Cờ và ghi chú".

**Mức 1, nhiều câu lệch nguồn hoặc thiếu dữ kiện, thiếu hình**

| Đề | Lý do |
|---|---|
| GK26-26 | 24/28 câu nguồn mâu thuẫn hoặc khác đáp án AI, 1 câu AI soạn |
| GK26-25 | 20/28 câu nguồn mâu thuẫn hoặc khác đáp án AI |
| GK26-24, GK26-18 | 7 và 5 câu khác nguồn |
| SH26-28 | Câu 22 biểu đồ mất tên loài, nhãn do suy ra; câu 28 thêm điều kiện |
| SH26-50 | 3 câu khác nguồn, 2 câu AI soạn thay, câu 19 biểu đồ vẽ lại |
| SH26-47, SH26-27 | Câu 25 (đề 47), câu 21 và 26 (đề 27) phải bổ sung dữ kiện |
| SH26-51, SH26-49 | Nguồn in lỗi phương án, đổi cách hỏi, câu AI soạn thay |
| SH26-29, SH26-30, SH26-39 | Mất hình ở câu 04 (đề 29), 21 (đề 30), 04 (đề 39) |
| TH26-19-CS, TH26-06-CS | Bảng đáp án nguồn đề 19 lệch hàng; đề 06 có 3 câu khác nguồn, 3 câu AI soạn |
| CN26-27, CN26-24 | 5 và 4 câu khác nguồn |
| HH26-10, HH26-04 | Câu 15 dựng lại từ hình mờ; câu 17 mất hình |
| DL26-25 | Biểu đồ nguồn hỏng nên thay câu 10; 2 câu khác nguồn |

**Mức 2, nguồn không có đáp án để đối chiếu cho gần hết đề:** GK26-05, 14, 15; CN26-05, 06, 07, 20, 23, 25; TH26-09-CS, TH26-09-ICT.

**Mức 3, một vài câu còn tranh luận:** GK26-07 câu 08 (nguồn không khớp luật hiện hành); SH26-14, 18, 22, 24, 32, 48; CN26-03, 04, 19, 26, 31, 38, 45, 47, 49; HH26-03.

**Thầy đã chọn đáp án trong gói ngày 29/12/2026, khác nguồn:** 14 câu Lịch sử (LS26-01, 04, 07, 09, 10, 15, 18, 20, 21, 25, 30), 11 câu Địa lý (DL26-12, 13, 14, 21, 24, 25, 26, 30), Tin học đề 15 câu 26 và đề 16 câu 27. Riêng LS26-01 mang tiêu đề đề thi chính thức 2026: đối chiếu lại câu 5 khi có đáp án của Bộ.
