import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, emptyState, field, hashPages, selectBox } from '../components/ui.js';
import { AREAS } from '../config/areas.js';
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import * as admin from '../repositories/admin-repository.js';
import { getPracticeOptions } from '../repositories/learning-repository.js';
import { DIFFICULTY_LABELS, formatDateTime, formatNumber, tidyTitle, topicOptions } from '../services/format.js';
import { fromVietnamTime } from '../services/class-service.js';
import { describeUsage, formatSize } from '../services/usage-service.js';
import { parseAnswerRows } from '../services/answer-import.js';
import { adminBankPath, adminExamPath, lessonPath, reviewPath } from '../services/navigation.js';
import { classesTab, grantChoices, historyBox, revokeButton } from './admin-classes.js';
import { libraryTab } from './admin-library.js';
import { reportsTab } from './admin-reports.js';
import { runAdminPage } from './admin-shell.js';
import { attemptsTab, learningPathTab } from './admin-study.js';
import { section, setTitle } from './shell.js';

export const REVIEW_LABELS = { extracted: 'Chờ duyệt', normalized: 'Chờ duyệt', needs_review: 'Bị chặn', approved: 'Đã duyệt', rejected: 'Loại' };
const KEY_LABELS = { approved: 'Đáp án đã duyệt', verified: 'Đáp án đã kiểm tra', draft: 'Đáp án nháp', missing: 'Chưa có đáp án' };
const ISSUE_LABELS = { package_note: 'Ghi chú của gói', formula_check: 'Kiểm tra công thức', figure_check: 'Kiểm tra hình', figure_missing: 'Thiếu hình', answer_unverified: 'Đáp án chưa đối chiếu', solution_unsplit: 'Lời giải chưa tách chữ', shared_context: 'Dữ kiện dùng chung', page_break: 'Câu qua trang', section_boundary_trimmed: 'Cắt ở ranh giới phần', heading_conflict: 'Lệch tiêu đề phần', number_reset: 'Số câu nhảy', duplicate_pair: 'Trùng câu', invalid_condition: 'Đề có lỗi', option_marker_missing: 'Thiếu ký hiệu phương án', manual_block: 'Chặn bằng tay',
  answer_differs: 'Đáp án khác hoặc thiếu ở nguồn', generated_replacement: 'Câu AI soạn thay', editor_note: 'Đã biên tập so với nguồn', answer_format: 'Có đơn vị hoặc cách làm tròn',
  answer_clear: 'Giải lại: đã rõ', answer_unsure: 'Giải lại: chưa chắc', question_broken: 'Giải lại: hỏng' };

const table = (head, rows) => el('div', { class: 'table-scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, head.map((label) => el('th', { scope: 'col' }, label)))), el('tbody', {}, rows)));

/** Vẽ một tab: tải xong mới hiện, lỗi thì báo tại chỗ. */
async function fill(panel, load) {
  panel.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
  try {
    panel.replaceChildren(...[await load(() => fill(panel, load))].flat());
  } catch (error) {
    if (error.status === undefined) console.error(error);
    panel.replaceChildren(alertBox(error.message, 'error'));
  }
}

/** Khóa đã lưu trữ chỉ hiện ở tab Tổng quan. */
const usedCourses = async () => (await admin.getOverview()).filter((course) => course.status !== 'archived');

function usagePanel(usage) {
  const { rows, isHigh } = describeUsage(usage);
  return el('section', { class: 'panel overview' }, el('div', { class: 'overview__head' }, el('h2', {}, 'Dung lượng hệ thống'), badge(isHigh ? 'Sắp đầy' : 'Còn chỗ', isHigh ? '' : 'active')),
    rows.map((row) => el('p', {}, `${row.label}: ${formatSize(row.used)} trên ${formatSize(row.limit)} của gói miễn phí (${formatNumber(Math.round(row.share * 100))}%)`)),
    usage.copy_bytes > 0 ? el('p', {}, `Trong đó ${formatSize(usage.copy_bytes)} là bản chép dữ liệu cũ, có thể dọn khi không cần quay lại nữa.`) : null,
    el('p', {}, `${formatNumber(usage.attempts)} lượt làm bài, ${formatNumber(usage.attempts_week)} lượt trong 7 ngày qua.`),
    isHigh ? alertBox('Đã dùng hơn 70% một mức của gói. Nên dọn bản chép cũ hoặc tính việc nâng gói trước khi đầy.', 'error') : null);
}

const overviewTab = async (reload) => {
  const [courses, usage] = await Promise.all([admin.getOverview(), admin.getUsage().catch(() => null)]); // thiếu số dung lượng thì vẫn hiện các khóa
  if (courses.length === 0) return emptyState('Chưa có khóa học', 'Nhập gói học liệu bằng công cụ import để bắt đầu.');
  return [usage ? usagePanel(usage) : null, ...courses.toSorted((a, b) => (a.status === 'archived') - (b.status === 'archived')).map((course) => el('section', { class: 'panel overview' },
    el('div', { class: 'overview__head' }, el('h2', {}, course.title), badge({ active: 'Đang mở', archived: 'Đã lưu trữ' }[course.status] ?? 'Chưa mở', course.status === 'active' ? 'active' : ''),
      course.status === 'active' ? actionButton('Đóng khóa', async () => { await admin.setCourseStatus(course.code, 'draft'); reload(); }, { variant: 'button--plain button--small', confirm: { title: 'Đóng khóa học?', body: 'Học sinh sẽ không bắt đầu được bài mới. Bài đang làm vẫn tiếp tục.' } })
        : actionButton('Mở khóa', async () => { await admin.setCourseStatus(course.code, 'active'); reload(); }, { variant: 'button--small', confirm: { title: 'Mở khóa học?', body: 'Học sinh đã được cấp quyền sẽ vào được các bài đã phát hành. Bài chưa duyệt vẫn khóa.' } })),
    course.status === 'archived' ? el('p', {}, 'Khóa đã được thay bằng khóa mới. Học sinh không thấy, dữ liệu vẫn giữ.') : course.engine === 'reading' ? [el('p', {}, `${course.open_exams}/${course.exams} ${course.kind === 'topic' ? 'chuyên đề' : 'đề'} sẵn sàng${course.status === 'active' ? '' : ', học sinh thấy khi khóa mở'}.`), el('a', { class: 'button button--small button--plain', href: siteUrl(adminBankPath(course.subject_code)) }, 'Quản lý đề và đáp án')] : el('dl', { class: 'stats' }, [
      ['Câu hỏi', course.questions], ['Sẵn sàng dùng', course.ready], ['Nội dung đã duyệt', course.approved], ['Bị chặn', course.blocked], ['Có đáp án duyệt', course.with_key],
      ['Có đáp án nháp', course.with_draft_key], ['Còn cờ kiểm tra', course.with_issues], ['Thiếu ảnh', course.missing_media], ['Bài đang mở', `${course.open_exams}/${course.exams}`], ['Lý thuyết đang mở', `${course.open_lessons}/${course.lessons}`],
    ].map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, typeof value === 'number' ? formatNumber(value) : value))))))].filter(Boolean);
};

const contentTab = async () => {
  const courses = (await usedCourses()).filter((course) => course.modules.length > 0);
  if (courses.length === 0) return emptyState('Chưa có khóa học');
  const list = el('div', {});
  const open = (code) => fill(list, async (reload) => {
    const module = await admin.getAdminModule(code);
    return [module.lessons.length > 0 ? el('section', {}, el('h2', {}, 'Lý thuyết'), table(['Bài', 'Trạng thái', ''], module.lessons.map((lesson) => el('tr', {},
      el('td', {}, el('a', { href: siteUrl(lessonPath(lesson.code)) }, lesson.title)), el('td', {}, badge(lesson.status === 'published' ? 'Đang mở' : 'Chưa mở', lesson.status === 'published' ? 'active' : '')),
      el('td', {}, actionButton(lesson.status === 'published' ? 'Đóng' : 'Mở', async () => { await admin.setLessonStatus(lesson.code, lesson.status === 'published' ? 'draft' : 'published'); reload(); },
        { variant: 'button--small button--plain', confirm: lesson.status === 'published' ? undefined : { title: 'Mở bài lý thuyết?', body: 'Bạn đã xem và đồng ý với nội dung bài này. Học sinh có quyền sẽ đọc được ngay khi khóa học mở.' } })))))) : null,
    module.exams.length > 0 ? el('section', {}, el('h2', {}, 'Bài luyện và đề'), table(['Bài', 'Câu sẵn sàng', 'Trạng thái'], module.exams.map((exam) => el('tr', {},
      el('td', {}, el('a', { href: siteUrl(adminExamPath(exam.code)) }, exam.title)), el('td', {}, exam.is_generated ? 'Tự tạo' : `${exam.ready}/${exam.questions}`), el('td', {}, badge({ published: 'Đang mở', admin_only: 'Chỉ quản trị viên' }[exam.status] ?? 'Chưa mở', exam.status === 'published' ? 'active' : '')))))) : null].filter(Boolean);
  });
  const saved = sessionStorage.getItem('on-thi-hoc-phan');
  const modules = courses.flatMap((course) => course.modules.map((module) => [module.code, `${course.title}: ${tidyTitle(module.title)}`]));
  const first = modules.some(([code]) => code === saved) ? saved : modules[0][0];
  open(first);
  return [field('Học phần', selectBox({ onchange: (event) => { sessionStorage.setItem('on-thi-hoc-phan', event.target.value); open(event.target.value); } }, modules, first)), list];
};

const questionsTab = async () => {
  const courses = await usedCourses();
  const trees = await Promise.all(courses.filter((course) => course.engine !== 'reading').map((course) => getPracticeOptions(course.code)));
  // Chỉ khóa có cây nhiều tầng mới cần lọc theo chuyên đề: khóa một tầng đã có bộ lọc học phần.
  const topics = trees.filter((tree) => tree.topics.some((topic) => topic.parent)).flatMap((tree) => topicOptions(tree.topics));
  const filter = { limit: 25, offset: 0, ...JSON.parse(sessionStorage.getItem('on-thi-loc-cau') ?? '{}') };
  const list = el('div', {});
  const load = () => fill(list, async () => {
    sessionStorage.setItem('on-thi-loc-cau', JSON.stringify(filter));
    const page = await admin.listQuestions(filter);
    sessionStorage.setItem('on-thi-ds-cau', JSON.stringify(page.items.map((item) => item.code)));
    const move = (step) => { filter.offset += step * filter.limit; load(); };
    const verified = page.items.filter((item) => item.key === 'verified').map((item) => item.code);
    return page.total === 0 ? emptyState('Không có câu nào khớp bộ lọc') : [
      el('p', { class: 'hint' }, `Câu ${filter.offset + 1} đến ${filter.offset + page.items.length} trong ${formatNumber(page.total)} câu`),
      table(['Mã câu', 'Dạng', 'Trang PDF', 'Nội dung', 'Đáp án', 'Cờ'], page.items.map((item) => el('tr', {},
        el('td', {}, el('a', { href: siteUrl(reviewPath(item.code)) }, item.code)), el('td', {}, QUESTION_TYPE_LABELS[item.type]), el('td', {}, item.page_start === item.page_end ? item.page_start : `${item.page_start}, ${item.page_end}`),
        el('td', {}, badge(REVIEW_LABELS[item.status], { approved: 'active', needs_review: 'danger' }[item.status])), el('td', {}, badge(KEY_LABELS[item.key], item.key === 'approved' ? 'active' : '')), el('td', {}, item.issues || '')))),
      el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset === 0, onclick: () => move(-1) }, 'Trang trước'),
        verified.length > 0 ? actionButton(`Duyệt ${verified.length} đáp án đã kiểm tra trên trang này`, async () => { await admin.approveAnswers(verified); load(); }, { confirm: { title: `Duyệt ${verified.length} đáp án?`, body: 'Các đáp án này sẽ được dùng để chấm bài học sinh.' } }) : null,
        el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset + page.items.length >= page.total, onclick: () => move(1) }, 'Trang sau'))];
  });
  const choose = (key, label, options) => field(label, selectBox({ onchange: (event) => { filter[key] = event.target.value; filter.offset = 0; load(); } }, [['', 'Tất cả'], ...options], filter[key]));
  let timer;
  load();
  return [el('div', { class: 'filters filters--grid' },
    field('Tìm', el('input', { type: 'search', value: filter.search ?? '', placeholder: 'Mã câu, mã đề hoặc chữ trong đề', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => { filter.search = event.target.value; filter.offset = 0; load(); }, 400); } })),
    choose('module', 'Học phần', courses.flatMap((course) => course.modules.map((module) => [module.code, `${course.title}: ${tidyTitle(module.title)}`]))),
    choose('type', 'Dạng câu', ['single_choice', 'true_false_group', 'short_answer'].map((type) => [type, QUESTION_TYPE_LABELS[type]])),
    choose('status', 'Nội dung', [['normalized', 'Chờ duyệt'], ['needs_review', 'Bị chặn'], ['approved', 'Đã duyệt']]),
    choose('key', 'Đáp án', Object.entries(KEY_LABELS)), choose('issue', 'Cờ và ghi chú', [['any', 'Có cờ bất kỳ'], ...Object.entries(ISSUE_LABELS)]),
    topics.length > 0 ? choose('topic', 'Chuyên đề', topics) : null, choose('difficulty', 'Độ khó', Object.entries(DIFFICULTY_LABELS)),
    field('Thứ tự', selectBox({ onchange: (event) => { filter.sort = event.target.value; filter.offset = 0; load(); } }, [['code', 'Theo mã câu'], ['priority', 'Ưu tiên kiểm tra']], filter.sort))), list];
};

const answersTab = async () => {
  const text = el('textarea', { rows: 10, placeholder: 'Dán ba cột từ Excel: mã câu, đáp án, lời giải\nNK26-TT02-001\tB\tVì ...\nNK26-TT02-013\tĐSSĐ\nNK26-TT02-018\t4,41' });
  const provenance = el('input', { type: 'text', maxlength: 500, placeholder: 'Ví dụ: Thầy Bằng giải, 27/12/2026' });
  const report = el('div', {});
  const run = async (apply) => {
    let rows;
    try {
      rows = parseAnswerRows(text.value);
    } catch {
      throw new Error('Không đọc được dữ liệu. Tệp JSON cần đúng cú pháp.');
    }
    const result = await admin.importAnswers(rows, provenance.value, apply);
    const count = (action) => result.rows.filter((row) => row.action === action).length;
    const replaced = result.rows.filter((row) => row.replaces_approved).length;
    report.replaceChildren(alertBox(apply ? `Đã lưu ${count('insert')} đáp án ở trạng thái nháp.` : `Xem trước: thêm ${count('insert')}, giống bản đang có ${count('skip')}, lỗi ${count('error')}${replaced > 0 ? `, khác đáp án đã duyệt ${replaced}` : ''}. Chưa ghi gì.`, result.errors > 0 ? 'error' : 'success'),
      result.errors > 0 ? table(['Mã câu', 'Lỗi'], result.rows.filter((row) => row.action === 'error').map((row) => el('tr', {}, el('td', {}, row.question_id ?? ''), el('td', {}, row.message)))) : '',
      !apply && result.errors === 0 && count('insert') > 0 ? actionButton(`Lưu ${count('insert')} đáp án nháp`, () => run(true)) : '');
  };
  return [el('p', {}, 'Đáp án nhập ở đây là bản nháp. Bạn mở từng câu để kiểm tra và duyệt, sau đó mới dùng để chấm. Đáp án đã duyệt không bị ghi đè.'),
    el('div', { class: 'form form--wide' }, field('Bảng đáp án', text, 'Trắc nghiệm viết A, B, C, D. Đúng sai viết ĐSSĐ theo thứ tự a, b, c, d. Trả lời ngắn viết số.'),
      field('Hoặc chọn tệp', el('input', { type: 'file', accept: '.json,.tsv,.txt', onchange: async (event) => { text.value = await event.target.files[0]?.text() ?? ''; } })),
      field('Nguồn đáp án', provenance, 'Ai giải hoặc lấy từ tài liệu nào.'), actionButton('Xem trước', () => run(false))), report];
};

/** Quyền cấp riêng thu hồi được ở đây; quyền qua lớp chỉ thu hồi được ở lớp. */
const accessDetails = (person, reload) => {
  const more = el('div', {});
  const loadMore = async () => {
    const { access, classes } = await admin.getPerson(person.user_id);
    const shared = access.filter((rule) => rule.class);
    more.replaceChildren(el('h4', {}, 'Quyền qua lớp'), shared.length === 0 ? el('p', {}, 'Không có.') : el('ul', { class: 'row-list' }, shared.map((rule) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, rule.title, el('p', {}, `Lớp ${rule.class}${rule.expires_at ? `, đến ${formatDateTime(rule.expires_at)}` : ''}${rule.active ? '' : ', đã hết hạn'}`))))),
      el('h4', {}, 'Lớp đã ở'), classes.length === 0 ? el('p', {}, 'Chưa vào lớp nào.') : el('ul', { class: 'row-list' }, classes.map((item) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, item.name, el('p', {}, `Từ ${formatDateTime(item.joined_at)}${item.left_at ? ` đến ${formatDateTime(item.left_at)}` : ''}`))))),
      historyBox({ userId: person.user_id }));
  };
  return el('details', { ontoggle: (event) => { if (event.target.open && more.children.length === 0) loadMore().catch((error) => more.replaceChildren(alertBox(error.message, 'error'))); } }, el('summary', {}, `Quyền cấp riêng (${person.access.length})`),
    el('ul', { class: 'row-list' }, person.access.map((rule) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, rule.title, rule.expires_at ? el('p', {}, `Đến ${formatDateTime(rule.expires_at)}`) : null), revokeButton(rule, reload)))), more);
};

const peopleTab = async () => {
  const list = el('div', {});
  const courses = await usedCourses();
  const access = await grantChoices(courses);
  let search = '';
  let offset = 0;
  const load = () => fill(list, async () => {
    const page = await admin.listPeople(search, offset);
    return page.total === 0 ? emptyState('Không tìm thấy tài khoản') : [table(['Tên', 'Email', 'Lớp', 'Vai trò', ''], page.items.map((person) => {
      const isTeacher = person.roles.includes('teacher');
      const course = selectBox({ 'aria-label': `Quyền cho ${person.full_name}` }, access.options);
      const until = el('input', { type: 'date', 'aria-label': `Hết hạn của ${person.full_name}` });
      return el('tr', {}, el('td', {}, person.full_name || 'Chưa đặt tên', person.status === 'suspended' ? badge('Đang khóa', 'danger') : null), el('td', {}, person.email ?? ''), el('td', {}, person.classes.join(', ')),
        el('td', {}, person.roles.map((role) => ({ student: 'Học sinh', teacher: 'Giáo viên', admin: 'Quản trị' }[role])).join(', ')),
        el('td', { class: 'table__actions' },
          actionButton(isTeacher ? 'Bỏ vai trò giáo viên' : 'Đặt làm giáo viên', async () => { await admin.setTeacher(person.user_id, !isTeacher); load(); }, { variant: 'button--small button--plain' }),
          person.roles.includes('admin') ? null : actionButton(person.status === 'active' ? 'Khóa tài khoản' : 'Mở lại', async () => { await admin.setPersonStatus(person.user_id, person.status === 'active' ? 'suspended' : 'active'); load(); }, { variant: 'button--small button--plain', confirm: person.status === 'active' ? { title: 'Khóa tài khoản?', body: 'Người này sẽ không xem được học liệu cho tới khi bạn mở lại.' } : undefined }),
          courses.length > 0 ? el('span', { class: 'inline-form' }, course, until, actionButton('Cấp quyền', async () => { await access.grant(course.value, { studentId: person.user_id, expiresAt: fromVietnamTime(until.value) }); load(); }, { variant: 'button--small button--plain', confirm: { title: 'Cấp quyền cho riêng người này?', body: 'Để trống ngày hết hạn thì quyền không có thời hạn.' } })) : null,
          accessDetails(person, load)));
    })), el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: offset === 0, onclick: () => { offset -= 25; load(); } }, 'Trang trước'),
      el('button', { type: 'button', class: 'button button--plain', disabled: offset + 25 >= page.total, onclick: () => { offset += 25; load(); } }, 'Trang sau'))];
  });
  let timer;
  load();
  return [el('input', { class: 'search', type: 'search', placeholder: 'Tìm theo tên hoặc email', 'aria-label': 'Tìm tài khoản', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => { search = event.target.value; offset = 0; load(); }, 300); } }), list];
};

const PAGES = { 'tong-quan': overviewTab, 'quan-ly': libraryTab, 'hoc-lieu': contentTab, 'cau-hoi': questionsTab, 'dap-an': answersTab, lop: classesTab(usedCourses), 'bao-loi': reportsTab, luot: attemptsTab, 'lo-trinh': learningPathTab, 'tai-khoan': peopleTab };
const LABELS = new Map(AREAS.admin.groups.flatMap(([, items]) => items.map((item) => [item.key, item.label])));

await runAdminPage(async () => {
  const title = el('h1', {});
  const body = el('div', {});
  hashPages(Object.keys(PAGES), (key) => {
    setTitle(`${LABELS.get(key)}, Quản trị`);
    title.textContent = LABELS.get(key);
    // Mỗi mục một khung riêng: mục cũ tải xong muộn không ghi đè lên mục đang xem.
    const panel = el('div', { class: 'tab-panel' });
    body.replaceChildren(panel);
    fill(panel, PAGES[key]);
  });
  return [section(title, body)];
});
