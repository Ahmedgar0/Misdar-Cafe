import { useState } from 'react';
import { Icon } from '../components/ui';
import type { FeedbackList } from '../lib/types';
import { ErrorBox, Page, dateTime, ok, rpc, useAction, useData } from './shared';

/** ملاحظات العملاء: الجديد أولاً، ويُعلَّم ما عولج */
export function FeedbackAdmin() {
  const [all, setAll] = useState(false);
  const list = useData(() => rpc<FeedbackList>('staff_feedback', { p_all: all }), [all], true);
  const act = useAction();
  const d = list.data;
  return (
    <Page title="ملاحظات العملاء" actions={
      <div className="seg" style={{ gridTemplateColumns: 'repeat(2, auto)' }}>
        <button type="button" className={all ? '' : 'on'} onClick={() => setAll(false)}>الجديدة</button>
        <button type="button" className={all ? 'on' : ''} onClick={() => setAll(true)}>الكل</button>
      </div>}>
      <ErrorBox text={list.error || act.error} />
      {d && d.count > 0 ? <div className="panel" style={{ maxWidth: 820 }}><span>متوسط التقييم في آخر 30 يوماً: <b className="num">{d.average} من 5</b> <span className="mute num">({d.count})</span></span></div> : null}
      <div className="stack" style={{ maxWidth: 820, gap: 10 }}>
        {d?.items.map((f) => (
          <div key={f.id} className={'panel' + (!f.handledAt && f.rating != null && f.rating <= 2 ? ' warn' : '')}>
            <div className="row">
              <span className="row" style={{ gap: 2, color: '#5a2e15' }} role="img" aria-label={f.rating ? f.rating + ' من 5' : 'بلا تقييم'}>
                {f.rating ? Array.from({ length: 5 }, (_, i) => <span key={i} style={{ opacity: i < f.rating! ? 1 : 0.2, display: 'flex' }}><Icon name="bean" size={20} /></span>) : <span className="small mute">بلا تقييم</span>}
              </span>
              <span className="small mute">{dateTime(f.createdAt)}{f.table ? ' · طاولة ' + f.table : ''}</span>
            </div>
            {f.body ? <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{f.body}</p> : null}
            <div className="row">
              {f.phone ? <a href={'https://wa.me/' + f.phone.replace(/\D/g, '')} target="_blank" rel="noreferrer" className="pill-btn" style={{ textDecoration: 'none', color: 'inherit', gap: 6, display: 'inline-flex', alignItems: 'center' }}>واتساب <span dir="ltr" className="num">{f.phone}</span></a> : <span className="small mute">لم يترك رقماً</span>}
              <button type="button" className={'pill-btn' + (f.handledAt ? '' : ' on')} disabled={act.busy} onClick={() => void act.run(() => ok(rpc('staff_feedback_done', { p_id: f.id, p_done: !f.handledAt }))).then(() => list.reload())}>{f.handledAt ? 'إعادة فتح' + (f.handledBy ? ' · عالجها ' + f.handledBy : '') : 'تمت المعالجة'}</button>
            </div>
          </div>
        ))}
        {d && !d.items.length ? <div className="dashed">{all ? 'لم تصل ملاحظات بعد.' : 'لا ملاحظات جديدة.'}</div> : null}
      </div>
    </Page>
  );
}
