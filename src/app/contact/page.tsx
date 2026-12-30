'use client';

import Footer from '@/components/Footer';

export default function ContactPage() {
  return (
    <>
      <section className="px-[20px] pt-[28px] pb-[18px] text-center">
        <h1 style={{ fontSize: 38, fontWeight: 800, letterSpacing: -1.3, color: 'var(--ink)' }}>
          Contact Us<span style={{ color: 'var(--gold)' }}></span>
        </h1>
        <p style={{ maxWidth: 340, margin: '14px auto 0', color: 'var(--ink-2)', fontSize: 14, lineHeight: 1.65 }}>
          Got any inquiries, questions or issues surrounding the service provided by Us, please use the links below.
        </p>
      </section>

      <div className="mx-[20px] mb-[18px]" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', borderRadius: 16, padding: 16 }}>
        <div className="grid grid-cols-2 gap-[8px]">
          <a href="https://wa.me/2348131560586" target="_blank" rel="noopener" className="flex items-center justify-center gap-[7px] py-[12px] text-[12px] font-bold rounded-[8px] no-underline" style={{ background: '#25D366', color: '#000' }}>
            <i className="fa-brands fa-whatsapp" /> WhatsApp
          </a>
          <a href="mailto:ifexxy9@gmail.com" className="flex items-center justify-center gap-[7px] py-[12px] text-[12px] font-semibold rounded-[8px] no-underline" style={{ background: 'transparent', color: 'var(--ink-2)', border: '1px solid var(--border)' }}>
            <i className="fa-solid fa-envelope" /> Email
          </a>
        </div>
      </div>

      

      <Footer />
    </>
  );
}
