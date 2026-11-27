import { CircleCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { sendEnquiry } from '../acc';

const field =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/5';

/** Enquiry / demo request. Goes to Astron Labs' CRM (Leads), with the campaign the visitor came from. */
export function EnquiryForm() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '').trim();
    if (!get('phone') && !get('email')) return setError('Please share a phone number or email so we can reach you.');
    setBusy(true);
    setError(null);
    try {
      await sendEnquiry({ name: get('name'), phone: get('phone'), email: get('email'), company: get('company'), interest: get('interest'), message: get('message'), website: get('website') });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="py-10 text-center" role="status">
        <CircleCheck className="mx-auto h-10 w-10 text-emerald-500" />
        <h3 className="mt-3 text-lg font-semibold">Thank you! We’ve got your message.</h3>
        <p className="muted mt-1 text-sm">Our team will call or WhatsApp you shortly.</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <label className="text-sm font-medium">
        Your name *
        <input name="name" required minLength={2} autoComplete="name" className={field} />
      </label>
      <label className="text-sm font-medium">
        Phone / WhatsApp
        <input name="phone" type="tel" autoComplete="tel" placeholder="+91" className={field} />
      </label>
      <label className="text-sm font-medium">
        Email
        <input name="email" type="email" autoComplete="email" className={field} />
      </label>
      <label className="text-sm font-medium">
        Shop / business name
        <input name="company" autoComplete="organization" className={field} />
      </label>
      <label className="text-sm font-medium sm:col-span-2">
        I want to
        <select name="interest" className={field} defaultValue="Free demo of SAHAASRA">
          <option>Free demo of SAHAASRA</option>
          <option>Know the pricing</option>
          <option>Help with my account</option>
          <option>Something else</option>
        </select>
      </label>
      <label className="text-sm font-medium sm:col-span-2">
        Message
        <textarea name="message" rows={3} className={field} placeholder="Tell us about your business (type, number of outlets…)" />
      </label>
      {/* Honeypot: hidden from people, filled by bots. */}
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <button type="submit" disabled={busy} className="btn btn-primary w-full px-6 py-3 sm:w-auto">
          {busy ? 'Sending…' : 'Send message'}
        </button>
      </div>
    </form>
  );
}
