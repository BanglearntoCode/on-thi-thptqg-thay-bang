/** Thời gian học, lịch và streak bằng giờ giả: mọi nhịp đi qua private.add_study_beat với mốc giờ chọn trước. */
import assert from 'node:assert/strict';
import { before, beforeEach, test } from 'node:test';
import { createDatabase } from './database.mjs';

const [AN, BINH] = ['a1', 'a2'].map((suffix) => `00000000-0000-0000-0000-0000000000${suffix}`);
let db;
const rows = async (sql, args) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await rows(sql, args))[0];
/** Nhịp mỗi phút từ giờ này tới giờ kia, giờ Việt Nam. */
const study = (from, to, { day = '2027-01-04', user = AN, step = 60 } = {}) => rows(`select private.add_study_beat($1, t) from generate_series($2::timestamptz, $3::timestamptz, make_interval(secs => $4)) t`,
  [user, `${day} ${from}+07`, `${day} ${to}+07`, step]);
const dayOf = async (day = '2027-01-04', user = AN) => { const row = await one('select seconds::float8 as seconds, is_streak from private.study_days where user_id = $1 and day = $2', [user, day]); return row ?? { seconds: 0, is_streak: false }; };
const chain = async (day) => { const row = await one('select * from private.streak_chain($1, $2)', [AN, day]); return [row.current, row.longest, row.misses_left]; };
const hits = (...days) => rows('insert into private.study_days (user_id, day, seconds, is_streak) select $1, d, 3600, true from unnest($2::date[]) d', [AN, days]);
const as = (user, sql, args) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '']);
  await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
  return (await tx.query(sql, args)).rows[0].value;
});

before(async () => { ({ db } = await createDatabase()); await rows('insert into auth.users select unnest($1::uuid[])', [[AN, BINH]]); });
beforeEach(async () => { await db.exec('delete from private.study_sessions; delete from private.study_days; delete from private.streak_rules where from_day > \'2026-12-29\''); });

test('khung giờ: chỉ phần nằm trong 19:00 đến 21:00 được tính cho streak, phần ngoài vẫn vào lịch', async () => {
  for (const [from, to, isStreak, minutes] of [['18:30', '19:40', false, 70], ['19:00', '20:00', true, 60], ['20:01', '21:00', false, 59], ['18:30', '20:00', true, 90], ['20:30', '22:00', false, 90]]) {
    await db.exec('delete from private.study_sessions; delete from private.study_days');
    await study(from, to);
    assert.deepEqual(await dayOf(), { seconds: minutes * 60, is_streak: isStreak }, `${from} đến ${to}`);
  }
});

test('nghỉ 4 phút vẫn liên tục, nghỉ 6 phút thì tính lại từ đầu', async () => {
  await study('19:00', '19:30'); await study('19:34', '20:05');
  assert.equal((await one('select count(*)::integer as n from private.study_sessions')).n, 1);
  assert.equal((await dayOf()).is_streak, true);
  await db.exec('delete from private.study_sessions; delete from private.study_days');
  await study('19:00', '19:40'); await study('19:46', '20:40');
  assert.equal((await one('select count(*)::integer as n from private.study_sessions')).n, 2);
  assert.deepEqual(await dayOf(), { seconds: 94 * 60, is_streak: false });
});

test('ba tab trong 60 phút chỉ được 60 phút, gửi dồn 100 nhịp không thêm thời gian', async () => {
  await rows("select private.add_study_beat($1, t) from (select t + make_interval(secs => tab * 17) as t from generate_series('2027-01-04 19:00+07'::timestamptz, '2027-01-04 19:59+07'::timestamptz, interval '1 minute') t, generate_series(0, 2) tab order by 1) x", [AN]);
  await study('20:00', '20:00');
  assert.equal(Math.round((await dayOf()).seconds), 3600);
  await rows("select private.add_study_beat($1, '2027-01-04 20:00+07') from generate_series(1, 100)", [AN]);
  await rows("select private.add_study_beat($1, '2027-01-04 19:30+07')", [AN]); // nhịp tới trễ
  assert.equal(Math.round((await dayOf()).seconds), 3600);
});

test('mất mạng 3 phút: nối tiếp nhưng chỉ cộng tối đa 90 giây; qua nửa đêm là phiên của ngày mới', async () => {
  await study('19:00', '19:10'); await study('19:13', '19:20');
  assert.equal((await dayOf()).seconds, 10 * 60 + 90 + 7 * 60);
  await study('23:50', '23:59', { day: '2027-01-05' }); await study('00:00', '00:05', { day: '2027-01-06' });
  assert.equal((await dayOf('2027-01-05')).seconds, 540);
  assert.equal((await dayOf('2027-01-06')).seconds, 300);
});

test('chuỗi: mỗi tuần lỡ một ngày vẫn giữ, lỡ hai ngày thì mất, đúng ở ranh giới tuần', async () => {
  const check = async (days, today, wanted, text) => { await db.exec('delete from private.study_days'); await hits(...days); assert.deepEqual(await chain(today), wanted, text); };
  // 04/01/2027 là thứ Hai.
  await check(['2027-01-04', '2027-01-05'], '2027-01-06', [2, 2, 1], 'hôm nay chưa học thì chưa tính là lỡ');
  await check(['2027-01-04', '2027-01-06'], '2027-01-06', [2, 2, 0], 'lỡ thứ Ba');
  await check(['2027-01-04', '2027-01-06'], '2027-01-08', [0, 2, 1], 'lỡ thứ Ba và thứ Năm');
  await check(['2027-01-04', '2027-01-06', '2027-01-08'], '2027-01-08', [1, 2, 1], 'mất rồi bắt đầu lại từ 1');
  await check(['2027-01-09', '2027-01-12'], '2027-01-12', [2, 2, 0], 'lỡ Chủ nhật và thứ Hai là hai tuần khác nhau');
  await check(['2027-01-08', '2027-01-11'], '2027-01-11', [1, 1, 1], 'lỡ thứ Bảy và Chủ nhật cùng một tuần');
  await check(['2027-01-04', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11', '2027-01-13'], '2027-01-13', [8, 8, 0], 'hai tuần liền nhau, mỗi tuần lỡ một ngày');
  await check([], '2027-01-13', [0, 0, 1], 'chưa có gì');
});

test('đổi quy tắc chỉ áp dụng từ ngày đổi', async () => {
  await study('19:00', '20:00');
  await rows("insert into private.streak_rules values ('2027-01-05', '20:00', '22:00', 1800, 300, 90, 2)");
  await study('19:00', '20:00', { day: '2027-01-05' });
  await study('20:00', '20:30', { day: '2027-01-06' });
  assert.deepEqual(await Promise.all(['2027-01-04', '2027-01-05', '2027-01-06'].map(async (day) => (await dayOf(day)).is_streak)), [true, false, true]);
  assert.deepEqual(await chain('2027-01-06'), [2, 2, 1]);
});

test('ô tối nay: trước giờ, còn đủ giờ, không còn đủ giờ, đã đạt', async () => {
  const at = async (time) => (await one('select private.tonight($1, $2) as value', [AN, `2027-01-04 ${time}+07`])).value;
  assert.deepEqual(await at('18:00'), { minutes: 0, state: 'before' });
  assert.equal((await at('19:59')).state, 'open');
  assert.equal((await at('20:01')).state, 'late');
  assert.equal((await at('21:30')).state, 'closed');
  await study('19:30', '20:05');
  assert.deepEqual(await at('20:06'), { minutes: 35, state: 'open' });
  assert.deepEqual(await at('20:15'), { minutes: 0, state: 'late' });
  await db.exec('delete from private.study_sessions'); await study('19:00', '20:00');
  assert.equal((await at('20:40')).state, 'done');
});

test('chúc mừng chỉ một lần dù mở nhiều máy; mỗi em chỉ thấy lịch của mình; khách không gọi được', async () => {
  const today = (await one('select private.today()::text as day')).day;
  await rows('insert into private.study_days (user_id, day, seconds, is_streak) values ($1, $2, 3900, true)', [AN, today]);
  assert.deepEqual(await as(AN, 'select public.claim_streak() as value'), { count: 1, is_best: true, rule: { start: '19:00', end: '21:00', minutes: 60, gap: 5, misses: 1 } });
  assert.equal(await as(AN, 'select public.claim_streak() as value'), null);
  assert.equal(await as(BINH, 'select public.claim_streak() as value'), null);
  const mine = await as(AN, 'select public.study_calendar() as value');
  assert.deepEqual(mine.days, [{ day: today, minutes: 65, streak: true }]);
  assert.deepEqual(mine.rule, { start: '19:00', end: '21:00', minutes: 60, gap: 5, misses: 1 });
  assert.deepEqual((await as(BINH, 'select public.study_calendar() as value')).days, []);
  assert.deepEqual(await as(BINH, 'select public.study_day($1) as value', [today]), { day: today, minutes: 0, streak: false, answers: 0, subjects: [] });
  const weeks = await as(AN, 'select public.study_weeks() as value');
  assert.deepEqual(weeks.map((week) => week.minutes), [0, 0, 0, 65]);
  assert.deepEqual(await as(BINH, 'select public.study_beat() as value'), { minutes: 0, has_news: false });
  for (const name of ['study_beat()', 'claim_streak()', 'study_calendar()', 'study_day(current_date)', 'study_weeks()']) await assert.rejects(as(null, `select public.${name} as value`), /permission denied|đăng nhập/);
  await assert.rejects(as(AN, 'select private.add_study_beat($1, now()) as value', [AN]), /permission denied/);
});
