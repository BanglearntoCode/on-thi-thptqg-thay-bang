/**
 * Câu gốc của bộ nhận xét. Sửa câu ở đây rồi chạy: node tao-du-lieu.mjs
 * Chỗ điền: {mon} {dung} {tong} {sai} {yeu1} {yeu2}. {yeu2} chỉ dùng ở kiểu dan_trai.
 * Mỗi nhóm có đúng 4 cách viết, để học sinh làm nhiều bài không gặp lại một đoạn.
 */

/** Mức theo tỷ lệ điểm đạt. tu: từ bao nhiêu phần trăm. */
export const MUC = [
  { ma: 'M1', tu: 0, tieu_de: 'Dựng lại từ phần cơ bản', nhom: 'thap' },
  { ma: 'M2', tu: 15, tieu_de: 'Đã có chỗ bắt đầu', nhom: 'thap' },
  { ma: 'M3', tu: 30, tieu_de: 'Nền tảng đang hình thành', nhom: 'thap' },
  { ma: 'M4', tu: 45, tieu_de: 'Có nền, cần chắc hơn', nhom: 'vua' },
  { ma: 'M5', tu: 60, tieu_de: 'Khá vững', nhom: 'vua' },
  { ma: 'M6', tu: 75, tieu_de: 'Vững', nhom: 'cao' },
  { ma: 'M7', tu: 90, tieu_de: 'Rất vững', nhom: 'cao' },
  { ma: 'M8', tu: 100, tieu_de: 'Trọn điểm', nhom: 'tuyet' },
];

/** Kiểu mất điểm và những mức có thể xảy ra, xếp theo thứ tự ưu tiên. Tổng đúng 50 cặp. */
export const KIEU = {
  lam_nhanh: ['M1', 'M2', 'M3', 'M4'],
  het_gio: ['M1', 'M2', 'M3', 'M4', 'M5'],
  bo_trong: ['M1', 'M2', 'M3', 'M4', 'M5'],
  sai_cau_de: ['M3', 'M4', 'M5', 'M6'],
  yeu_dung_sai: ['M2', 'M3', 'M4', 'M5', 'M6'],
  yeu_tra_loi_ngan: ['M2', 'M3', 'M4', 'M5', 'M6'],
  yeu_van_dung: ['M3', 'M4', 'M5', 'M6', 'M7'],
  tap_trung: ['M3', 'M4', 'M5', 'M6', 'M7'],
  dan_trai: ['M2', 'M3', 'M4', 'M5'],
  can_bang: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8'],
};

export const BOI_CANH = ['ngan', 'dau', 'tang', 'giam', 'giu'];
export const BOI_CANH_TRON_DIEM = ['ngan', 'dau', 'tang', 'giu', 'lien_tiep'];

export const MO_DAU = {
  M1: [
    'Em đúng {dung}/{tong} câu {mon}, nên việc cần nhất lúc này là học lại từng phần nhỏ.',
    'Bài {mon} này còn quá sức với em: đúng {dung}/{tong} câu.',
    'Với {dung}/{tong} câu đúng, em nên tạm gác đề {mon} dài và quay về các dạng cơ bản.',
    'Kết quả {dung}/{tong} cho thấy nhiều phần của bài {mon} này em chưa nắm được cách làm.',
  ],
  M2: [
    'Em đúng {dung}/{tong} câu {mon}. Đã có phần làm được, nhưng phần lớn điểm vẫn còn ở phía trước.',
    'Với {dung}/{tong} câu đúng, em mới nắm được một ít ở môn {mon}, kiến thức còn rời rạc.',
    'Bài {mon} này em đúng {dung}/{tong} câu, đủ để thấy phần nào đã quen và phần nào phải học lại.',
    'Kết quả {dung}/{tong} cho thấy em mới làm được những câu {mon} quen thuộc nhất.',
  ],
  M3: [
    'Em đúng {dung}/{tong} câu {mon}. Nền tảng đã có, nhưng nhiều câu quen vẫn để mất điểm.',
    'Với {dung}/{tong} câu đúng, em đang ở đoạn dễ tăng điểm nhất của môn {mon}: chỉ cần chắc các dạng cơ bản.',
    'Bài {mon} này em đúng {dung}/{tong} câu. Em hiểu bài ở một số phần, nhưng chưa đều.',
    'Kết quả {dung}/{tong} cho thấy em nắm được ý chính của môn {mon}, còn cách làm thì chưa ổn định.',
  ],
  M4: [
    'Em đúng {dung}/{tong} câu {mon}. Em đã có nền, phần còn thiếu là độ chắc.',
    'Với {dung}/{tong} câu đúng, em làm được khoảng một nửa bài {mon} và còn nhiều điểm có thể lấy lại.',
    'Bài {mon} này em đúng {dung}/{tong} câu, một kết quả trung bình với vài phần làm khá tốt.',
    'Kết quả {dung}/{tong} cho thấy em xử lý được dạng quen của môn {mon}, nhưng đổi cách hỏi là dễ vướng.',
  ],
  M5: [
    'Em đúng {dung}/{tong} câu {mon}. Kiến thức khá vững, giờ là lúc khép lại các lỗ hổng cuối.',
    'Với {dung}/{tong} câu đúng, em đã làm chủ phần lớn bài {mon} này.',
    'Bài {mon} này em đúng {dung}/{tong} câu, một kết quả khá và có cơ sở để đi tiếp.',
    'Kết quả {dung}/{tong} cho thấy em nắm chắc phần cơ bản của môn {mon} và bắt đầu làm được câu khó hơn.',
  ],
  M6: [
    'Em đúng {dung}/{tong} câu {mon}. Đây là một bài làm vững.',
    'Với {dung}/{tong} câu đúng, em xử lý tốt hầu hết bài {mon} này.',
    'Bài {mon} này em đúng {dung}/{tong} câu, chỉ còn vài chỗ cần gọt lại.',
    'Kết quả {dung}/{tong} cho thấy em hiểu bài và giữ được độ chính xác tốt ở môn {mon}.',
  ],
  M7: [
    'Em đúng {dung}/{tong} câu {mon}. Em chỉ còn cách trọn điểm một chút.',
    'Với {dung}/{tong} câu đúng, bài {mon} này của em gần như trọn vẹn.',
    'Bài {mon} này em đúng {dung}/{tong} câu, rất chắc tay.',
    'Kết quả {dung}/{tong} cho thấy em làm chủ gần hết nội dung {mon} trong bài.',
  ],
  M8: [
    'Em đúng cả {tong}/{tong} câu {mon}. Một bài làm trọn vẹn.',
    'Trọn điểm: {tong}/{tong} câu {mon} đều đúng.',
    'Bài {mon} này em không mất điểm nào, đúng đủ {tong}/{tong} câu.',
    'Đúng {tong}/{tong} câu {mon}, em đã làm chủ toàn bộ nội dung trong bài.',
  ],
};

/** Làm quá nhanh thì điểm chưa cho biết sức học: không kết luận theo mức điểm, chỉ khuyên làm lại chậm hơn. */
export const LAM_NHANH = {
  tieu_de: 'Làm lại chậm hơn nhé',
  ket_qua: {
    M1: [
      'Em nộp bài {mon} này rất nhanh, mới đúng {dung}/{tong} câu.',
      'Bài {mon} có {tong} câu mà em làm xong rất nhanh, nên mới đúng {dung} câu.',
      'Em đúng {dung}/{tong} câu {mon}, thời gian làm quá ngắn so với số câu.',
      'Với thời gian ngắn như vậy, em mới kịp đúng {dung}/{tong} câu {mon}.',
    ],
    M2: [
      'Em làm bài {mon} này rất nhanh và đúng {dung}/{tong} câu.',
      'Trong thời gian rất ngắn, em đúng {dung}/{tong} câu {mon}.',
      'Bài {mon} này em lướt khá vội, đúng {dung}/{tong} câu.',
      'Em đã có {dung}/{tong} câu {mon} đúng dù làm rất nhanh.',
    ],
    M3: [
      'Làm rất nhanh, em vẫn đúng {dung}/{tong} câu {mon}.',
      'Em đúng {dung}/{tong} câu {mon} trong thời gian ngắn hơn nhiều so với cần thiết.',
      'Kết quả {dung}/{tong} câu {mon} đến từ một lần làm rất nhanh.',
      'Em xong bài {mon} sớm, đúng {dung}/{tong} câu.',
    ],
    M4: [
      'Dù làm rất nhanh, em đã đúng {dung}/{tong} câu {mon}.',
      'Em đúng {dung}/{tong} câu {mon} và vẫn còn nhiều thời gian chưa dùng.',
      'Bài {mon} này em đi rất nhanh mà vẫn đúng {dung}/{tong} câu.',
      'Em lấy được {dung}/{tong} câu {mon} trong thời gian rất ngắn.',
    ],
  },
  boi_canh: {
    ngan: [
      'Điểm lần này chưa phản ánh đúng sức của em.',
      'Bài ngắn cũng cần đọc kỹ từng câu thì điểm mới nói đúng sức của em.',
      'Hãy xem đây là lần làm nháp, chưa phải sức thật của em.',
      'Làm chậm lại, em mới thấy rõ phần nào mình đã biết.',
    ],
    dau: [
      'Đây là đề đầu tiên của em ở môn này, nhưng chưa nên lấy điểm này làm mốc.',
      'Mốc đầu tiên nên là một lần làm đủ thời gian, nên điểm này chưa tính.',
      'Lần đầu làm đề mà vội như vậy thì điểm chưa cho biết sức của em.',
      'Em hãy làm một lần đủ thời gian rồi mới lấy điểm đó làm mốc.',
    ],
    tang: [
      'Điểm cao hơn các bài gần đây, và em còn có thể tốt hơn nếu đọc kỹ.',
      'So với các bài gần đây em đã nhích lên, làm chậm lại sẽ cho biết sức thật.',
      'Kết quả nhỉnh hơn mức gần đây, nhưng làm vội nên chưa phải sức thật của em.',
      'Em đang đi lên, nhưng cần một lần làm đủ thời gian để biết chắc.',
    ],
    giam: [
      'Điểm thấp hơn các bài gần đây, nhiều khả năng vì em làm vội.',
      'Kết quả kém các lần trước, nhưng làm nhanh thế này thì chưa nói lên sức của em.',
      'Lần này em hụt so với mọi khi, hãy làm lại đủ thời gian trước khi lo lắng.',
      'Bài này chưa bằng những bài gần đây, tốc độ làm bài có thể là lý do chính.',
    ],
    giu: [
      'Điểm ngang các bài gần đây, làm chậm lại em sẽ biết mình có thể hơn không.',
      'Kết quả gần như không đổi, nhưng làm vội nên chưa cho biết hết sức của em.',
      'Mức này giống các lần trước, em hãy thử dùng hết thời gian xem khác thế nào.',
      'Em vẫn ở mức gần đây dù làm rất nhanh, đọc kỹ hơn thì điểm mới nói đúng sức của em.',
    ],
  },
};

export const MAT_DIEM = {
  het_gio: [
    'Em hết giờ khi còn câu chưa làm, nên một phần điểm mất vì tốc độ chứ không hẳn vì kiến thức.',
    'Thời gian là điều làm em mất điểm nhiều nhất: các câu còn lại chưa kịp trả lời.',
    'Em dừng quá lâu ở một số câu nên không còn giờ cho phần sau.',
    'Bài kết thúc trước khi em đi hết các câu, vì vậy điểm chưa phản ánh hết phần em biết.',
  ],
  bo_trong: [
    'Em bỏ trống khá nhiều câu, và đó là nơi mất điểm lớn nhất.',
    'Nhiều câu chưa có câu trả lời, trong đó có phần {yeu1}.',
    'Em còn ngại những câu chưa chắc nên để trống, dù bỏ trống thì chắc chắn không có điểm.',
    'Điểm mất chủ yếu ở các câu để trống, không phải ở các câu em đã làm.',
  ],
  lam_nhanh: [
    'Nhiều câu sai có thể tránh được nếu em đọc đề kỹ hơn.',
    'Có {sai} câu chưa trọn điểm, chưa rõ vì chưa biết hay vì đọc vội.',
    'Tốc độ làm bài đang nhanh hơn độ chính xác, nhất là ở phần {yeu1}.',
    'Em làm quá nhanh so với số câu, nên khó phân biệt câu chưa biết với câu đọc vội.',
  ],
  sai_cau_de: [
    'Đáng tiếc nhất là các câu dễ: em làm được câu khó hơn nhưng lại sai ở mức cơ bản.',
    'Em mất điểm ở những câu lẽ ra phải lấy trọn, nhất là phần {yeu1}.',
    'Câu cơ bản sai nhiều hơn câu khó, dấu hiệu của đọc đề vội hoặc nhầm khái niệm.',
    'Lỗi của em nằm ở phần nền, không nằm ở câu khó.',
  ],
  yeu_dung_sai: [
    'Dạng đúng sai kéo điểm của em xuống: chỉ lệch một ý là điểm cả câu giảm mạnh.',
    'Em mất nhiều điểm ở câu đúng sai hơn hẳn các dạng khác.',
    'Ở câu đúng sai, em thường đúng vài ý nhưng chưa đủ cả bốn.',
    'Điểm yếu rõ nhất là dạng đúng sai, nơi phải xét từng ý thay vì chọn một đáp án.',
  ],
  yeu_tra_loi_ngan: [
    'Phần trả lời ngắn mất điểm nhiều nhất, vì không có phương án để loại trừ.',
    'Em làm trắc nghiệm ổn hơn hẳn phần phải tự ra kết quả.',
    'Khi không có sẵn đáp án để chọn, em dễ sai ở bước cuối.',
    'Dạng trả lời ngắn đang là chỗ hụt, nhất là phần {yeu1}.',
  ],
  yeu_van_dung: [
    'Phần cơ bản đã ổn, điểm còn thiếu nằm ở câu vận dụng.',
    'Em chắc câu quen, nhưng gặp câu phải ghép nhiều bước thì hay dừng giữa chừng.',
    'Câu khó là ranh giới hiện tại của em, rõ nhất ở phần {yeu1}.',
    'Em biết kiến thức nhưng chưa quen dùng nó trong tình huống mới.',
  ],
  tap_trung: [
    'Phần lớn điểm mất dồn vào {yeu1}, các phần khác khá ổn.',
    'Chỉ riêng phần {yeu1} đã lấy đi từ một nửa số điểm bị mất trở lên.',
    'Lỗ hổng của em rất rõ và chỉ nằm ở một chỗ: {yeu1}.',
    'Nếu làm chắc phần {yeu1}, em sẽ lấy lại được nhiều điểm nhất.',
  ],
  dan_trai: [
    'Điểm mất rải ở nhiều phần, trong đó {yeu1} và {yeu2} nên được xem trước.',
    'Em sai mỗi phần một ít, nhiều nhất là {yeu1} rồi tới {yeu2}.',
    'Không có một lỗ hổng lớn, mà là nhiều chỗ chưa chắc như {yeu1} và {yeu2}.',
    'Lỗi trải đều qua các phần, nên hãy xử lý từng phần một, bắt đầu từ {yeu1} rồi {yeu2}.',
  ],
};

/** Kiểu cân bằng viết riêng theo nhóm mức, vì ý nghĩa khác hẳn nhau. */
export const MAT_DIEM_CAN_BANG = {
  thap: [
    'Phần cần học lại trước là {yeu1}.',
    'Em mất điểm nhiều nhất ở {yeu1}, nên bắt đầu từ đó.',
    'Chỗ hụt lớn nhất trong bài là {yeu1}.',
    'Trong các phần còn yếu, {yeu1} là phần nên gỡ đầu tiên.',
  ],
  vua: [
    'Phần còn mất điểm nhiều nhất là {yeu1}.',
    'Em chưa ổn định ở {yeu1}, lúc đúng lúc sai.',
    'Điểm có thể lấy lại nhanh nhất nằm ở {yeu1}.',
    'Phần {yeu1} đang giữ em lại, dù các phần khác đã khá đều.',
  ],
  cao: [
    'Vài điểm còn thiếu nằm ở {yeu1}.',
    'Chỗ duy nhất đáng xem lại là {yeu1}.',
    'Em chỉ còn vướng nhẹ ở {yeu1}.',
    'Phần {yeu1} là nơi còn sót lỗi.',
  ],
};

export const BOI_CANH_CAU = {
  ngan: [
    'Chỉ sau một bài ngắn, em đã có một việc cụ thể để làm tiếp.',
    'Bài ngắn này đủ để chọn phần học tiếp theo.',
    'Em vừa mất ít phút để biết nên bắt đầu từ đâu.',
    'Từ bài ngắn này, em có thể vào thẳng phần cần học.',
  ],
  dau: [
    'Đây là đề đầu tiên của em ở môn này, hãy lấy nó làm mốc để so với lần sau.',
    'Em vừa có mốc đầu tiên, những đề sau sẽ cho thấy mình tiến bộ ra sao.',
    'Lần đầu làm trọn một đề là bước quan trọng, từ giờ em có mốc để vượt qua.',
    'Đây là điểm xuất phát, mục tiêu lần tới là hơn chính kết quả này.',
  ],
  tang: [
    'So với các bài gần đây, em đang tiến bộ rõ, cách học hiện tại có hiệu quả.',
    'Kết quả này cao hơn mức gần đây của em, hãy giữ nhịp học đó.',
    'Em đang đi lên so với những bài trước, công sức vừa qua đã thành điểm.',
    'Điểm lần này tốt hơn các lần gần đây, em đang đi đúng hướng.',
  ],
  giam: [
    'Kết quả thấp hơn các bài gần đây, nên hãy xem lại câu sai trước khi làm đề mới.',
    'Lần này em hụt so với mức quen thuộc của mình, sửa xong bài này rồi hãy đi tiếp.',
    'Điểm giảm so với các lần trước, có thể do đề chạm vào phần em ít ôn.',
    'Bài này chưa bằng những bài gần đây, nhưng nó chỉ ra đúng phần cần ôn lại.',
  ],
  giu: [
    'Mức này ngang với các bài gần đây, muốn bứt lên em cần đổi cách ôn chứ không chỉ làm thêm đề.',
    'Em đang giữ phong độ ổn định, bước tiếp theo là gỡ phần yếu để tăng điểm.',
    'Kết quả gần như không đổi so với các lần trước, nên hãy tập trung sửa câu sai.',
    'Em ổn định qua nhiều bài, giờ là lúc chọn một phần để nâng hẳn lên.',
  ],
  tron_ngan: [
    'Bài ngắn này quá vừa sức, em sẵn sàng cho một đề đầy đủ.',
    'Em đã qua bài ngắn rất gọn, hãy thử sức với đề dài hơn.',
    'Sau bài ngắn này, một đề đủ thời gian sẽ hợp với em hơn.',
    'Em nên chuyển sang đề đầy đủ để thử cả kiến thức lẫn sức bền.',
  ],
  tron_dau: [
    'Đề đầu tiên đã trọn điểm, một khởi đầu rất tốt.',
    'Ngay lần đầu em đã đạt mức cao nhất, hãy tìm thử thách khó hơn.',
    'Mốc đầu tiên của em đã là trọn điểm.',
    'Em mở đầu bằng kết quả đẹp nhất có thể.',
  ],
  tron_tang: [
    'So với các bài gần đây, em đã tiến một bước lớn.',
    'Từ mức trước đó lên trọn điểm, công sức sửa lỗi của em đã có kết quả.',
    'Em vừa vượt hẳn các kết quả gần đây của mình.',
    'Đây là kết quả cao nhất trong những bài gần đây của em.',
  ],
  tron_giu: [
    'Các bài gần đây của em đều ở mức rất cao, lần này thì trọn vẹn.',
    'Em đang giữ phong độ cao một cách ổn định.',
    'Từ gần trọn điểm, em đã khép lại những lỗi cuối cùng.',
    'Phong độ của em rất đều qua những bài gần đây.',
  ],
  tron_lien_tiep: [
    'Em đã trọn điểm nhiều bài liền, mức đề này không còn là thử thách.',
    'Chuỗi bài trọn điểm cho thấy em nên chuyển sang câu khó hơn.',
    'Thêm một bài trọn điểm nữa, em đang rất ổn định.',
    'Trọn điểm liên tiếp là dấu hiệu em đã sẵn sàng cho mức cao hơn.',
  ],
};

/** Mỗi câu là đúng một việc làm được ngay. */
export const VIEC_TIEP = {
  het_gio: [
    'Lần tới, câu nào nghĩ quá 2 phút chưa ra thì đánh dấu rồi đi tiếp.',
    'Hãy làm một lượt hết các câu dễ trước, sau đó mới quay lại câu khó.',
    'Em nên luyện 5 câu {yeu1} có bấm giờ để tăng tốc.',
    'Lần sau, hãy chừa 10 phút cuối cho những câu đã đánh dấu.',
  ],
  bo_trong: [
    'Lần tới, đừng để trống câu nào: loại bớt phương án rồi chọn.',
    'Hãy mở lại các câu để trống, đọc lời giải và tự làm lại một lần.',
    'Hôm nay chỉ cần làm lại 5 câu đã bỏ trống, bắt đầu từ {yeu1}.',
    'Trước khi nộp, hãy xem bảng câu và điền nốt những ô còn trống.',
  ],
  lam_nhanh: [
    'Làm lại bài này chậm hơn, gạch chân điều đề hỏi trước khi chọn.',
    'Làm lại {sai} câu sai với tốc độ chậm hơn, em sẽ biết câu nào thật sự chưa hiểu.',
    'Làm lại bài chậm hơn và soát một lượt trước khi nộp.',
    'Làm lại bài chậm hơn theo quy tắc: đọc đề hai lần, tính một lần, soát một lần.',
  ],
  sai_cau_de: [
    'Hãy sửa các câu cơ bản bị sai trước, đây là số điểm dễ lấy lại nhất.',
    'Đọc lại lý thuyết {yeu1} trong 10 phút rồi làm lại các câu dễ đã sai.',
    'Lần tới, hãy soát riêng các câu dễ trước khi nộp.',
    'Em nên ghi lại lý do sai của từng câu dễ: nhầm khái niệm hay đọc vội.',
  ],
  yeu_dung_sai: [
    'Hãy luyện 4 câu đúng sai, với mỗi ý ghi ra lý do vì sao đúng hoặc sai.',
    'Lần tới, xét từng ý riêng và đừng để ý trước ảnh hưởng ý sau.',
    'Em nên làm lại các câu đúng sai của bài này, bắt đầu từ {yeu1}.',
    'Khi gặp câu đúng sai, hãy làm chắc ba ý dễ trước rồi mới dồn sức cho ý khó.',
  ],
  yeu_tra_loi_ngan: [
    'Hãy luyện 5 câu trả lời ngắn và viết đủ các bước, không tính nhẩm.',
    'Lần tới, kiểm tra đơn vị và cách làm tròn trước khi điền kết quả.',
    'Em nên làm lại các câu trả lời ngắn đã sai, so từng bước với lời giải.',
    'Khi luyện trắc nghiệm, hãy che các phương án và tự ra kết quả trước.',
  ],
  yeu_van_dung: [
    'Mỗi ngày làm 2 câu vận dụng phần {yeu1}, tự nghĩ 5 phút rồi mới xem lời giải.',
    'Hãy đọc lời giải các câu khó và ghi lại bước đầu tiên của từng câu.',
    'Em nên giảm câu dễ, dành thời gian cho câu khó phần {yeu1}.',
    'Chọn một câu khó đã sai, làm lại sau 3 ngày mà không nhìn lời giải.',
  ],
  tap_trung: [
    'Hãy dành 3 buổi tới chỉ cho {yeu1}, chưa cần làm đề mới.',
    'Đọc lại lý thuyết {yeu1}, rồi luyện 10 câu cùng phần.',
    'Em nên sửa các câu {yeu1} trong bài này ngay hôm nay.',
    'Làm chắc {yeu1} trước, rồi làm lại một đề để so kết quả.',
  ],
  dan_trai: [
    'Mỗi ngày gỡ một phần, bắt đầu bằng 5 câu {yeu1}.',
    'Hãy sửa {sai} câu sai của bài này trước khi làm đề mới.',
    'Tuần này ôn {yeu1}, tuần sau chuyển sang {yeu2}.',
    'Em nên làm bài ngắn 10 câu mỗi ngày, trộn {yeu1} với {yeu2}.',
  ],
};

export const VIEC_TIEP_CAN_BANG = {
  thap: [
    'Hôm nay chỉ cần đọc lại lý thuyết {yeu1} và làm 5 câu dễ.',
    'Hãy xem lời giải các câu {yeu1} đã sai, rồi tự làm lại từng câu.',
    'Em nên học {yeu1} trong 20 phút, sau đó làm một bài ngắn.',
    'Bắt đầu bằng những câu cơ bản nhất của {yeu1}, đúng liền 5 câu thì đi tiếp.',
  ],
  vua: [
    'Hãy sửa {sai} câu sai, rồi luyện thêm 5 câu {yeu1}.',
    'Em nên ôn {yeu1} trước khi làm đề tiếp theo.',
    'Hôm nay luyện 10 câu {yeu1}, xen câu dễ với câu khó.',
    'Làm lại các câu {yeu1} đã sai sau 3 ngày để chắc là mình đã hiểu.',
  ],
  cao: [
    'Sửa nốt {sai} câu sai rồi thử một đề khó hơn.',
    'Hãy luyện thêm vài câu khó phần {yeu1} để khép lại lỗi cuối.',
    'Em nên làm đề mới có bấm giờ và cố giữ độ chính xác này.',
    'Xem lại lời giải phần {yeu1} một lần là đủ, sau đó chuyển sang câu vận dụng.',
  ],
  tuyet: [
    'Bước tiếp theo là một đề khó hơn hoặc rút ngắn thời gian làm bài.',
    'Hãy thử làm đề kế tiếp trong 80% thời gian cho phép.',
    'Em có thể chuyển sang môn cần nhiều điểm hơn và quay lại đây sau một tuần.',
    'Hãy thách một người bạn làm cùng bài để so cách giải.',
  ],
};

/** Dùng khi bài không có chuyên đề nào được phân loại, nên không điền được {yeu1}. */
export const MAT_DIEM_CHUNG = [
  'Điểm mất nằm ở {sai} câu chưa đúng, nên xem lại từng câu.',
  'Em còn {sai} câu cần sửa trong bài này.',
  'Phần cần xem lại là {sai} câu chưa trọn điểm.',
  '{sai} câu chưa đúng là chỗ lấy lại điểm nhanh nhất.',
];
export const VIEC_TIEP_CHUNG = [
  'Mở lời giải từng câu sai, rồi tự làm lại mà không nhìn.',
  'Hôm nay chỉ cần sửa 5 câu sai đầu tiên của bài.',
  'Ghi lại lý do sai của từng câu trước khi làm đề mới.',
  'Sửa các câu sai hôm nay, làm lại chúng sau 3 ngày.',
];
