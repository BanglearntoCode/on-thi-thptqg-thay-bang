-- Ngày thi do quản trị đặt, lộ trình từng tuần tới ngày thi, nhiệm vụ mỗi ngày lấy chuyên đề của tuần.
-- Lộ trình là hàm thuần private.build_plan: cùng đầu vào thì cùng kết quả. Trạng thái chuyên đề chụp lại đầu mỗi tuần nên việc của tuần không đổi giữa chừng.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230110000_study_plan.sql.

-- Ngày thi -----------------------------------------------------------------------------------------

create table private.exam_day (
  only_row boolean primary key default true check (only_row),
  starts_on date not null,
  ends_on date not null check (ends_on between starts_on and starts_on + 7),
  is_official boolean not null default false,
  source_url text not null check (source_url ~ '^https://[^\s<>"]+$'),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index on private.exam_day (updated_by);
comment on table private.exam_day is 'Nơi duy nhất lưu ngày thi tốt nghiệp. Giao diện, lộ trình và mốc sắp tới đều đọc ở đây';
insert into private.exam_day (starts_on, ends_on, is_official, source_url) values ('2027-06-11', '2027-06-12', false,
  'https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/tu-van-phap-luat/122621/ky-thi-tot-nghiep-thpt-2027-khi-nao-dien-ra-theo-quyet-dinh-2308-qd-bgddt-nam-2026-con-bao-nhieu-ngay-nua-den-ky-thi');

create function public.exam_day() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('date', d.starts_on, 'end', d.ends_on, 'is_official', d.is_official, 'source', d.source_url) from private.exam_day d
$$;

create function public.admin_set_exam_day(p_date date, p_end date, p_official boolean, p_source text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin();
begin
  if p_date is null or p_end is null or p_end < p_date or p_end > p_date + 7 then perform app.fail(400, 'Ngày thi cuối phải từ ngày thi đầu tới 7 ngày sau đó'); end if;
  if p_date < private.today() or p_date > private.today() + 730 then perform app.fail(400, 'Ngày thi phải ở trong hai năm tới'); end if;
  if coalesce(p_source, '') !~ '^https://[^\s<>"]+$' then perform app.fail(400, 'Liên kết nguồn phải bắt đầu bằng https://'); end if;
  update private.exam_day set starts_on = p_date, ends_on = p_end, is_official = coalesce(p_official, false), source_url = p_source, updated_by = me, updated_at = now();
  return public.exam_day();
end $$;

-- Dữ liệu của lộ trình ------------------------------------------------------------------------------

create table private.study_plans (
  student_id uuid primary key references auth.users (id) on delete cascade,
  since date not null, -- ngày bắt đầu tính việc của tuần này
  settings jsonb not null, -- ngày thi, môn, định hướng, mục tiêu, số phút
  basis jsonb not null, -- trạng thái chuyên đề lúc lập
  moves jsonb not null default '{}', -- {chuyên đề: thứ Hai của tuần học sinh dời tới}
  plan jsonb not null,
  carried boolean not null default false, -- tuần trước còn việc chưa xong nên đã chia lại
  updated_at timestamptz not null default now()
);
comment on table private.study_plans is 'Lộ trình từng tuần của học sinh, tính lại đầu mỗi tuần hoặc khi đổi môn, mục tiêu, số phút, ngày thi';

-- Chuyên đề phải học sau chuyên đề khác. Còn lại theo thứ tự của môn.
create table private.topic_needs (topic text not null, needs text not null, primary key (topic, needs), check (topic <> needs));
insert into private.topic_needs (topic, needs) values
  ('reading:topic:TOAN-CD07', 'reading:topic:TOAN-CD06'), ('reading:topic:TOAN-CD10', 'reading:topic:TOAN-CD08'), ('reading:topic:TOAN-CD12', 'reading:topic:TOAN-CD09'),
  ('standard:topic:hoa-hoc-nguyen-to-nhom-ia-va-iia', 'standard:topic:hoa-hoc-kim-loai'), ('standard:topic:hoa-hoc-kim-loai-chuyen-tiep-va-phuc-chat', 'standard:topic:hoa-hoc-kim-loai'),
  ('standard:topic:di-truyen-nhiem-sac-the', 'standard:topic:di-truyen-phan-tu'), ('standard:topic:quy-luat-di-truyen', 'standard:topic:di-truyen-nhiem-sac-the'),
  ('standard:topic:di-truyen-quan-the', 'standard:topic:quy-luat-di-truyen'), ('standard:topic:di-truyen-nguoi', 'standard:topic:quy-luat-di-truyen'), ('standard:topic:cong-nghe-di-truyen', 'standard:topic:di-truyen-phan-tu'),
  ('standard:topic:cong-nghe-dien-tu-tuong-tu', 'standard:topic:cong-nghe-linh-kien-dien-tu'), ('standard:topic:cong-nghe-dien-tu-so', 'standard:topic:cong-nghe-linh-kien-dien-tu'),
  ('standard:topic:cong-nghe-vi-dieu-khien', 'standard:topic:cong-nghe-dien-tu-so');

alter table private.exam_day enable row level security;
alter table private.study_plans enable row level security;
alter table private.topic_needs enable row level security;
revoke all on private.exam_day, private.study_plans, private.topic_needs from public, anon, authenticated;

-- Các mốc của lộ trình. Sửa ở đây thì mọi lộ trình lập sau đó đổi theo.
create function private.plan_rules() returns jsonb
language sql immutable set search_path = '' as $$
  select '{"minutes": 30,
    "need": {"unknown": 30, "review": 25, "rising": 10, "solid": 0},
    "phases": {"exam_only_below": 3, "short_below": 8, "short": {"exam": 0.35, "mix": 0.25}, "long": {"exam": 0.2, "mix": 0.2, "max": 5}},
    "smallest": 5, "mix_max": 70}'::jsonb
$$;

/* Lập lộ trình. Đầu vào:
   {since, exam, minutes, moves: {chuyên đề: tuần}, subjects: [{code, share, per_question, exam_minutes, topics: [{id, state, answered, weight, position, needs: [id]}]}]}
   share: phần thời gian của môn, tổng bằng 1. per_question: số phút một câu. weight: tỉ lệ câu của chuyên đề trong đề thật.
   Đầu ra: {weeks: [{start, days, budget, phase, items: [{subject, kind, topic, questions, minutes}]}], later: [{subject, topic}]}
   kind: topic (luyện chuyên đề), mix (câu trộn và câu sai), exam (một đề đầy đủ). phase: learn, mix, exam. */
create function private.build_plan(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  rules jsonb := private.plan_rules(); smallest integer := (rules ->> 'smallest')::integer;
  since date := (p ->> 'since')::date; last_day date := (p ->> 'exam')::date - 1; monday date := date_trunc('week', since::timestamp)::date;
  total_weeks integer; exam_weeks integer; mix_weeks integer; learn_weeks integer; part jsonb;
  codes text[]; shares numeric[]; per numeric[]; papers numeric[]; n integer;
  t_id text[]; t_subject integer[]; t_left integer[]; t_weight numeric[]; t_from date[]; t_needs jsonb[]; t_kept boolean[]; t integer;
  weeks jsonb := '[]'; items jsonb; w integer; week_start date; days integer; budget numeric; free numeric; pool numeric; mine numeric; phase text; q integer; s integer; k integer; pass integer; found integer; room numeric; pace numeric[];
begin
  if since > last_day then return '{"weeks": [], "later": []}'; end if;
  total_weeks := (date_trunc('week', last_day::timestamp)::date - monday) / 7 + 1;
  if ceil((last_day - since + 1) / 7.0) < (rules #>> '{phases,exam_only_below}')::integer then exam_weeks := total_weeks; mix_weeks := 0;
  elsif total_weeks < (rules #>> '{phases,short_below}')::integer then
    part := rules #> '{phases,short}'; exam_weeks := greatest(1, round(total_weeks * (part ->> 'exam')::numeric)); mix_weeks := greatest(1, round(total_weeks * (part ->> 'mix')::numeric));
  else
    part := rules #> '{phases,long}'; exam_weeks := least((part ->> 'max')::integer, round(total_weeks * (part ->> 'exam')::numeric)); mix_weeks := least((part ->> 'max')::integer, round(total_weeks * (part ->> 'mix')::numeric));
  end if;
  learn_weeks := total_weeks - exam_weeks - mix_weeks;

  select array_agg(x.v ->> 'code' order by x.o), array_agg((x.v ->> 'share')::numeric order by x.o), array_agg((x.v ->> 'per_question')::numeric order by x.o), array_agg((x.v ->> 'exam_minutes')::numeric order by x.o)
    into codes, shares, per, papers from jsonb_array_elements(p -> 'subjects') with ordinality x(v, o);
  n := coalesce(cardinality(codes), 0);
  if n = 0 then return '{"weeks": [], "later": []}'; end if;

  -- Số câu cần làm ở mỗi chuyên đề: theo trạng thái, chuyên đề hay ra trong đề thì nhiều hơn. Xếp: cần ôn trước, trong đó hay ra trước; còn lại theo thứ tự của môn.
  with listed as (
    select x.o as subject, y.v ->> 'id' as id, y.v ->> 'state' as state, coalesce((y.v ->> 'answered')::integer, 0) as answered, coalesce((y.v ->> 'weight')::numeric, 0) as weight, (y.v ->> 'position')::integer as pos,
        coalesce(y.v -> 'needs', '[]') as needs, (p -> 'moves' ->> (y.v ->> 'id'))::date as moved, jsonb_array_length(x.v -> 'topics') as topics
      from jsonb_array_elements(p -> 'subjects') with ordinality x(v, o) cross join lateral jsonb_array_elements(x.v -> 'topics') y(v)),
  sized as (select l.*, (rules -> 'need' ->> l.state)::integer as base from listed l),
  counted as (select z.*, case when z.base = 0 then 0 else greatest(smallest, (round(z.base * least(1.5, greatest(0.6, z.weight * z.topics)) / 5) * 5)::integer - case when z.state = 'unknown' then z.answered else 0 end) end as need from sized z)
  select array_agg(c.id order by c.rank), array_agg(c.subject order by c.rank), array_agg(c.need order by c.rank), array_agg(c.weight order by c.rank), array_agg(case when c.moved >= monday then c.moved end order by c.rank), array_agg(c.needs order by c.rank), array_agg(true order by c.rank)
    into t_id, t_subject, t_left, t_weight, t_from, t_needs, t_kept
    from (select counted.*, row_number() over (order by state <> 'review', case when state = 'review' then -weight else 0 end, pos, id) as rank from counted where need > 0) c;

  -- Không đủ thời gian cho mọi phần: để sau chuyên đề ít ra nhất, trừ phần học sinh tự dời và phần mà chuyên đề khác còn cần.
  days := least(7, (least(monday + 6, last_day) - since) + 1);
  room := (p ->> 'minutes')::numeric * (case when learn_weeks > 0 then days + 7 * (learn_weeks - 1) + 3.5 * mix_weeks else 0 end) * 0.9;
  for s in 1..n loop
    loop
      exit when (select coalesce(sum(t_left[i] * per[s]), 0) from generate_subscripts(t_id, 1) i where t_subject[i] = s and t_kept[i]) <= room * shares[s];
      select i into found from generate_subscripts(t_id, 1) i where t_subject[i] = s and t_kept[i] and t_from[i] is null
        and not exists (select 1 from generate_subscripts(t_id, 1) j where t_kept[j] and t_needs[j] ? t_id[i]) order by t_weight[i], i desc limit 1;
      exit when found is null;
      t_kept[found] := false;
    end loop;
    -- Dư thời gian thì rải chuyên đề đều các tuần, không dồn hết vào tuần đầu.
    pace[s] := (select coalesce(sum(t_left[i] * per[s]), 0) from generate_subscripts(t_id, 1) i where t_subject[i] = s and t_kept[i]) / greatest(1, learn_weeks) * 1.25;
  end loop;

  for w in 1..total_weeks loop
    week_start := monday + 7 * (w - 1);
    days := least(week_start + 6, last_day) - greatest(week_start, since) + 1;
    budget := (p ->> 'minutes')::numeric * days; free := budget; items := '[]';
    phase := case when w > learn_weeks + mix_weeks then 'exam' when w > learn_weeks then 'mix' else 'learn' end;
    pool := case phase when 'learn' then budget else budget / 2 end;
    -- Lượt 1: mỗi môn dùng phần của mình. Lượt 2: thời gian lẻ còn lại dồn cho môn nào còn việc.
    for pass in 1..2 loop
      for k in 1..n loop
        s := 1 + (k + w - 2) % n;
        mine := case when pass = 1 then least(pool, budget * shares[s] * case phase when 'learn' then 1 else 0.5 end, greatest(pace[s], smallest * per[s])) else pool end;
        loop
          -- Chuyên đề dời tới tuần này đi trước, kể cả trong chặng luyện đề.
          select i into found from generate_subscripts(t_id, 1) i where t_subject[i] = s and t_kept[i] and t_left[i] > 0 and coalesce(t_from[i], week_start) <= week_start and (phase <> 'exam' or t_from[i] is not null)
            and least(t_left[i], smallest) * per[s] <= least(mine, pool)
            and (t_from[i] is not null or not exists (select 1 from generate_subscripts(t_id, 1) j where t_kept[j] and t_left[j] > 0 and t_needs[i] ? t_id[j]))
            order by t_from[i] is null, i limit 1;
          exit when found is null or (pass = 2 and exists (select 1 from jsonb_array_elements(items) x where x ->> 'subject' = codes[s]));
          q := least(t_left[found], floor(least(mine, pool) / per[s])::integer);
          -- Không để lại vài câu lẻ cho tuần sau.
          if t_left[found] - q between 1 and smallest - 1 and q > smallest then q := greatest(smallest, t_left[found] - smallest); end if;
          exit when q < 1;
          t_left[found] := t_left[found] - q; mine := mine - q * per[s]; pool := pool - q * per[s]; free := free - q * per[s];
          items := items || jsonb_build_object('subject', codes[s], 'kind', 'topic', 'topic', t_id[found], 'questions', q, 'minutes', ceil(q * per[s]));
          exit when t_left[found] > 0;
        end loop;
      end loop;
    end loop;
    if phase = 'exam' then
      -- Mỗi môn tối đa hai đề một tuần, chừa một phần năm thời gian để sửa câu sai. Tuần sau đổi môn đi trước.
      for pass in 1..2 loop
        for k in 1..n loop
          s := 1 + (k + w - 2) % n;
          mine := free - case when exists (select 1 from jsonb_array_elements(items) x where x ->> 'kind' = 'exam') then budget * 0.2 else 0 end;
          if papers[s] <= mine then
            free := free - papers[s]; items := items || jsonb_build_object('subject', codes[s], 'kind', 'exam', 'topic', null, 'questions', 1, 'minutes', papers[s]);
          end if;
        end loop;
      end loop;
    end if;
    mine := free;
    for k in 1..n loop
      s := 1 + (k + w - 2) % n;
      q := least((rules ->> 'mix_max')::integer, floor(mine * shares[s] / per[s])::integer);
      -- Phần chia quá nhỏ thì dồn cho một môn.
      if q < smallest and k = 1 and mine * greatest(shares[s], 0.5) < smallest * per[s] * 2 then q := least((rules ->> 'mix_max')::integer, floor(mine / per[s])::integer); end if;
      if q >= smallest and q * per[s] <= free then
        free := free - q * per[s]; items := items || jsonb_build_object('subject', codes[s], 'kind', 'mix', 'topic', null, 'questions', q, 'minutes', ceil(q * per[s]));
      end if;
    end loop;
    weeks := weeks || jsonb_build_object('start', week_start, 'days', days, 'budget', budget, 'phase', phase, 'items', items);
  end loop;
  return jsonb_build_object('weeks', weeks, 'later', (select coalesce(jsonb_agg(jsonb_build_object('subject', codes[t_subject[i]], 'topic', t_id[i]) order by t_subject[i], t_weight[i] desc, i), '[]') from generate_subscripts(t_id, 1) i where t_left[i] > 0));
end $$;

-- Chuyên đề của một môn với trạng thái của học sinh, tỉ lệ câu trong đề thật và điểm hiện tại. Môn không có chuyên đề thì dùng dạng bài, cùng cách với bản đồ chuyên đề.
create function private.plan_basis(p_user uuid, p_subject uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare bank text := private.subject_engine(p_subject); my_track text := private.subject_track(p_user, p_subject); wrong text[]; entry numeric; paper_minutes integer; paper_questions integer;
begin
  select array_agg(distinct i ->> 'topic') filter (where not (i ->> 'is_correct')::boolean and i ->> 'topic' is not null), max(e.correct * 10.0 / nullif(e.total, 0)) into wrong, entry
    from (select r.* from private.entry_results r where r.student_id = p_user and r.subject_id = p_subject order by r.created_at desc limit 1) e left join lateral jsonb_array_elements(e.items) i on true;
  if bank = 'reading' then
    select mode() within group (order by e.duration_minutes), mode() within group (order by e.question_count) into paper_minutes, paper_questions from private.thpt_exams e join public.courses c on c.id = e.course_id where c.subject_id = p_subject and e.kind <> 'topic' and e.status = 'published';
  else
    select mode() within group (order by e.duration_seconds / 60), mode() within group (order by (select count(*) from private.exam_items i where i.exam_id = e.id and i.included)) into paper_minutes, paper_questions from public.exams e where e.subject_id = p_subject and e.status = 'published';
  end if;
  return (with catalog as (select c.resource_id, c.title, c.position from private.topic_catalog(p_subject) c where c.release_state = 'released' and split_part(c.resource_id, ':', 1) = bank),
    listed as (select * from catalog union all
      select private.skill_resource(k.id), k.name_vi, k.sort from private.thpt_skills k where bank = 'reading' and not exists (select 1 from catalog)
        and exists (select 1 from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.skill = k.id and e.status = 'published' and c.subject_id = p_subject)),
    seen as (select private.skill_resource(x.skill) as topic, x.n from (select q.skill, count(*) as n from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id
          where bank = 'reading' and c.subject_id = p_subject and e.kind <> 'topic' and e.status = 'published' group by q.skill) x
      union all select 'standard:topic:' || private.topic_root(x.topic_id), x.n from (select qt.topic_id, count(*) as n from public.exams e join private.exam_items i on i.exam_id = e.id and i.included join private.question_topics qt on qt.question_id = i.question_id and qt.is_primary
          where bank = 'standard' and e.subject_id = p_subject and e.status = 'published' group by qt.topic_id) x),
    shares as (select s.topic, sum(s.n) / sum(sum(s.n)) over () as weight from seen s where s.topic in (select resource_id from listed) group by s.topic),
    answers as materialized (select h.topic, h.points, h.max_points, row_number() over (partition by h.topic order by h.answered_at desc, h.attempt_id desc, h.position desc) as n, row_number() over (order by h.answered_at desc, h.attempt_id desc, h.position desc) as latest from private.stat_answers(p_user, p_subject) h where not h.blank),
    rates as (select a.topic, count(*) as answered, sum(a.points) filter (where a.n <= 10) / nullif(sum(a.max_points) filter (where a.n <= 10), 0) as last10, sum(a.points) filter (where a.n <= 20) / nullif(sum(a.max_points) filter (where a.n <= 20), 0) as last20 from answers a group by a.topic)
    select jsonb_build_object('track', my_track, 'exam_minutes', coalesce(paper_minutes, 50), 'per_question', round(coalesce(paper_minutes::numeric / nullif(paper_questions, 0), 2), 2),
      'score', coalesce((select round(sum(a.points) / nullif(sum(a.max_points), 0) * 10, 1) from answers a where a.latest <= 40 having count(*) >= 10), round(entry, 1)), 'has_entry', entry is not null,
      'topics', coalesce(jsonb_agg(jsonb_build_object('id', l.resource_id, 'title', l.title, 'answered', coalesce(r.answered, 0), 'weight', round(coalesce(s.weight, 0), 4), 'position', l.position,
        'state', case when coalesce(r.answered, 0) < 10 and l.title = any (wrong) then 'review' else private.topic_level(coalesce(r.answered, 0), r.last10, r.last20) end,
        'needs', (select coalesce(jsonb_agg(x.needs order by x.needs), '[]') from private.topic_needs x where x.topic = l.resource_id)) order by l.position, l.resource_id), '[]'))
    from listed l left join rates r on r.topic = l.resource_id left join shares s on s.topic = l.resource_id left join public.topics t on l.resource_id = 'standard:topic:' || t.code and t.subject_id = p_subject
    where t.track is null or my_track is null or t.track = my_track);
end $$;

-- Ghép cài đặt và trạng thái thành đầu vào của build_plan. Môn còn xa mục tiêu được nhiều thời gian hơn, tối đa gấp đôi.
create function private.plan_input(p_since date, p_settings jsonb, p_basis jsonb, p_moves jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with weighed as (select x.code, x.o, p_basis -> x.code as b, 1 + case when p_settings -> 'goals' ? x.code then least(5, greatest(0, (p_settings -> 'goals' ->> x.code)::numeric - coalesce((p_basis -> x.code ->> 'score')::numeric, 0))) / 5 else 0 end as w
    from jsonb_array_elements_text(p_settings -> 'subjects') with ordinality x(code, o))
  select jsonb_build_object('since', p_since, 'exam', p_settings ->> 'exam', 'minutes', coalesce((p_settings ->> 'minutes')::integer, (private.plan_rules() ->> 'minutes')::integer), 'moves', p_moves,
    'subjects', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'share', w / (select sum(w) from weighed), 'per_question', b -> 'per_question', 'exam_minutes', b -> 'exam_minutes', 'topics', b -> 'topics') order by o), '[]') from weighed))
$$;

-- Việc của tuần đã làm tới đâu. Chuyên đề: số câu đã trả lời ở chuyên đề đó. Trộn: các câu khác của môn, không tính trong đề đầy đủ. Đề: số đề đã nộp.
create function private.plan_progress(p_user uuid, p_plan jsonb, p_since date) returns jsonb
language sql stable set search_path = '' as $$
  with items as (select i.v, i.o, i.v ->> 'subject' as code, i.v ->> 'kind' as kind, i.v ->> 'topic' as topic, (i.v ->> 'questions')::integer as need from jsonb_array_elements(p_plan #> '{weeks,0,items}') with ordinality i(v, o)),
  papers as materialized (select a.id, s.code, a.kind from private.stat_attempts(p_user) a join public.subjects s on s.id = a.subject_id where a.submitted_at is not null and private.local_day(a.submitted_at) >= p_since),
  answers as materialized (select s.code, h.topic, p.kind in ('exam', 'mock') as in_paper from private.stat_answers(p_user) h join public.subjects s on s.id = h.subject_id left join papers p on p.id = h.attempt_id where not h.blank and private.local_day(h.answered_at) >= p_since),
  by_topic as (select i.*, least(i.need, (select count(*) from answers a where a.code = i.code and a.topic = i.topic))::integer as did from items i where i.kind = 'topic'),
  scored as (select b.o, b.v, b.did from by_topic b
    union all select i.o, i.v, least(i.need, case i.kind when 'exam' then (select count(*) from papers p where p.code = i.code and p.kind in ('exam', 'mock')) - (select count(*) from items e where e.kind = 'exam' and e.code = i.code and e.o < i.o)
      else (select count(*) from answers a where a.code = i.code and not coalesce(a.in_paper, false)) - (select coalesce(sum(b.did), 0) from by_topic b where b.code = i.code) end)::integer from items i where i.kind <> 'topic')
  select coalesce(jsonb_agg(v || jsonb_build_object('done', greatest(0, did)) order by o), '[]') from scored
$$;

-- Lộ trình đang dùng của học sinh; lập lại khi sang tuần mới hoặc khi đổi cài đặt. Trả về null khi chưa chọn môn hoặc kỳ thi đã bắt đầu.
create function private.ensure_plan(p_user uuid) returns private.study_plans
language plpgsql set search_path = '' as $$
declare r private.study_plans; c private.study_choices; wanted jsonb; fresh jsonb; subject_code text; today date := private.today(); monday date := date_trunc('week', private.today()::timestamp)::date; exam date := (select d.starts_on from private.exam_day d); is_new boolean;
begin
  select * into c from private.study_choices x where x.student_id = p_user;
  if not found or exam is null or exam <= today then return null; end if;
  wanted := jsonb_build_object('exam', exam, 'subjects', (select jsonb_agg(s.code order by s.position) from public.subjects s where s.status <> 'hidden' and (s.code = 'toan' or s.code = any (c.subjects))), 'tracks', c.tracks, 'goals', c.goals, 'minutes', c.minutes_per_day);
  select * into r from private.study_plans x where x.student_id = p_user;
  if found and r.settings = wanted and r.since >= monday then return r; end if;
  perform pg_advisory_xact_lock(hashtextextended('plan' || p_user::text, 0));
  select * into r from private.study_plans x where x.student_id = p_user;
  if found and r.settings = wanted and r.since >= monday then return r; end if;
  is_new := r.student_id is null or r.since < monday;
  if is_new then
    r.carried := r.student_id is not null and exists (select 1 from jsonb_array_elements(private.plan_progress(p_user, r.plan, r.since)) i where (i ->> 'done')::integer < (i ->> 'questions')::integer);
    r.since := case when r.student_id is null then today else monday end;
    r.basis := '{}';
  end if;
  fresh := '{}';
  -- Đổi cài đặt giữa tuần: môn đã có thì giữ trạng thái chụp đầu tuần, để việc đã làm trong tuần vẫn được tính.
  for subject_code in select jsonb_array_elements_text(wanted -> 'subjects') loop
    fresh := fresh || jsonb_build_object(subject_code, case when not is_new and r.basis ? subject_code and r.settings -> 'tracks' -> subject_code is not distinct from wanted -> 'tracks' -> subject_code then r.basis -> subject_code
      else private.plan_basis(p_user, (select s.id from public.subjects s where s.code = subject_code)) end);
  end loop;
  r.moves := (select coalesce(jsonb_object_agg(m.key, m.value), '{}') from jsonb_each(coalesce(r.moves, '{}')) m where (m.value #>> '{}')::date >= monday);
  insert into private.study_plans as x (student_id, since, settings, basis, moves, plan, carried) values (p_user, r.since, wanted, fresh, r.moves, private.build_plan(private.plan_input(r.since, wanted, fresh, r.moves)), r.carried)
    on conflict (student_id) do update set since = excluded.since, settings = excluded.settings, basis = excluded.basis, moves = excluded.moves, plan = excluded.plan, carried = excluded.carried, updated_at = now() returning * into r;
  return r;
end $$;

-- state: ready, no_choice (chưa chọn môn), over (kỳ thi đã bắt đầu).
create function public.study_plan() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); r private.study_plans; names jsonb;
begin
  r := private.ensure_plan(me);
  if r.student_id is null then return jsonb_build_object('state', case when exists (select 1 from private.study_choices c where c.student_id = me) then 'over' else 'no_choice' end, 'exam', public.exam_day()); end if;
  select jsonb_object_agg(t ->> 'id', t ->> 'title') into names from jsonb_each(r.basis) b cross join lateral jsonb_array_elements(b.value -> 'topics') t;
  return jsonb_build_object('state', 'ready', 'exam', public.exam_day(), 'minutes', coalesce((r.settings ->> 'minutes')::integer, (private.plan_rules() ->> 'minutes')::integer), 'has_minutes', r.settings -> 'minutes' <> 'null', 'carried', r.carried,
    'subjects', r.settings -> 'subjects', 'no_entry', (select coalesce(jsonb_agg(x.code order by x.o), '[]') from jsonb_array_elements_text(r.settings -> 'subjects') with ordinality x(code, o) where not (r.basis -> x.code ->> 'has_entry')::boolean),
    'names', coalesce(names, '{}'), 'moves', r.moves, 'weeks', r.plan -> 'weeks', 'later', r.plan -> 'later',
    'now', (select coalesce(jsonb_agg(i.v || case when i.v ->> 'kind' = 'topic' then jsonb_build_object('access', private.study_access(i.v ->> 'topic'), 'is_skill', i.v ->> 'topic' like 'reading:topic:%' and not exists (select 1 from private.thpt_exams e where e.kind = 'topic' and e.id = split_part(i.v ->> 'topic', ':', 3)),
        'course', (select c.code from public.topics t cross join lateral private.topic_courses(t.id) c where i.v ->> 'topic' = 'standard:topic:' || t.code and c.status = 'active' order by c.position limit 1)) else '{}' end order by i.o), '[]')
      from jsonb_array_elements(private.plan_progress(me, r.plan, r.since)) with ordinality i(v, o)));
end $$;

-- Dời một chuyên đề sang tuần khác. p_week là thứ Hai của tuần; để trống thì trả về chỗ cũ.
create function public.move_plan_topic(p_topic text, p_week date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); r private.study_plans; next_moves jsonb;
begin
  r := private.ensure_plan(me);
  if r.student_id is null then perform app.fail(409, 'Bạn chưa có lộ trình'); end if;
  if not exists (select 1 from jsonb_each(r.basis) b cross join lateral jsonb_array_elements(b.value -> 'topics') t where t ->> 'id' = p_topic) then perform app.fail(404, 'Không tìm thấy chuyên đề này trong lộ trình'); end if;
  if p_week is not null and not exists (select 1 from jsonb_array_elements(r.plan -> 'weeks') w where (w ->> 'start')::date = p_week) then perform app.fail(400, 'Tuần này không nằm trong lộ trình'); end if;
  next_moves := case when p_week is null then r.moves - p_topic else r.moves || jsonb_build_object(p_topic, p_week) end;
  update private.study_plans x set moves = next_moves, plan = private.build_plan(private.plan_input(x.since, x.settings, x.basis, next_moves)), updated_at = now() where x.student_id = me;
  return public.study_plan();
end $$;

-- Nhiệm vụ hôm nay -----------------------------------------------------------------------------------

-- Chuyên đề của tuần hiện tại ở một môn; trống khi chưa có lộ trình.
create function private.week_topics(p_user uuid, p_subject uuid) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(i ->> 'topic'), '{}') from private.study_plans r cross join lateral jsonb_array_elements(r.plan #> '{weeks,0,items}') i join public.subjects s on s.code = i ->> 'subject'
    where r.student_id = p_user and s.id = p_subject and i ->> 'kind' = 'topic' and r.since >= date_trunc('week', private.today()::timestamp)::date
$$;

do $patch$
declare p record; body text;
begin
  for p in select * from (values
    -- Câu đến hạn vẫn đi trước. Phần "cần ôn" lấy chuyên đề của tuần; tuần không có chuyên đề thì chọn như cũ.
    ('private.mission_pick(uuid,uuid,date,boolean)', $a$quota_weak integer := round(target * 0.3);$a$, $b$quota_weak integer := round(target * 0.3); this_week text[] := private.week_topics(p_user, p_subject);$b$),
    ('private.mission_pick(uuid,uuid,date,boolean)', $a$when p.skill in (select skill from weak) or$a$, $b$when p.topic = any (this_week) then 2
          when cardinality(this_week) = 0 and p.skill in (select skill from weak) or cardinality(this_week) = 0 and$b$),
    ('private.mission_pick(uuid,uuid,date,boolean)', $a$or p.skill_title in (select title from entry) then 2$a$, $b$or cardinality(this_week) = 0 and p.skill_title in (select title from entry) then 2$b$),
    ('private.today_mission(uuid,boolean)', $a$  for s in select * from private.mission_subjects(p_user, private.today())$a$, $b$  perform private.ensure_plan(p_user);
  for s in select * from private.mission_subjects(p_user, private.today())$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Không vá được %', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;
-- Có chuyên đề của tuần thì phần còn lại của nhiệm vụ dành hết cho chuyên đề đó.
do $patch$
declare body text := pg_get_functiondef('private.mission_pick(uuid,uuid,date,boolean)'::regprocedure);
begin
  if position('then c.so_far > quota_weak' in body) = 0 then raise exception 'Không vá được mission_pick'; end if;
  execute replace(body, 'then c.so_far > quota_weak', 'then c.so_far > case when cardinality(this_week) > 0 then target - quota_due else quota_weak end');
end $patch$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname in ('exam_day', 'admin_set_exam_day', 'plan_rules', 'build_plan', 'plan_basis', 'plan_input', 'plan_progress', 'ensure_plan', 'study_plan', 'move_plan_topic', 'week_topics') loop
    execute format('revoke all on routine %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.exam_day() to anon, authenticated;
grant execute on function public.admin_set_exam_day(date, date, boolean, text), public.study_plan(), public.move_plan_topic(text, date) to authenticated;
