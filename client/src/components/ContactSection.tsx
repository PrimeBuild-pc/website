import { useEffect, useRef, useState } from "react";
import { FaEnvelope, FaMapMarkerAlt, FaInstagram, FaDiscord } from "react-icons/fa";
import { Link } from "wouter";
import AnimatedElement from "@/lib/AnimatedElement";
import { useToast } from "@/hooks/use-toast";
import { trackFormSubmit, trackSocialClick } from "@/lib/analytics";
import { SectionHeader } from "./SectionHeader";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "light" | "dark" | "auto";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

const ContactSection = () => {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    requestType: "",
    subject: "",
    message: "",
    // Honeypot field: real users won't see this (hidden via CSS)
    website: ""
  });

  const initialState = { name: "", email: "", requestType: "", subject: "", message: "", website: "" };

  useEffect(() => {
    if (!turnstileSiteKey || !turnstileRef.current) return;

    const renderWidget = () => {
      if (!window.turnstile || !turnstileRef.current || turnstileWidgetIdRef.current) return;

      turnstileWidgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        theme: "dark",
        callback: (token: string) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
    };

    if (window.turnstile) {
      renderWidget();
      return;
    }

    const scriptId = "cf-turnstile-script";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;

    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.addEventListener("load", renderWidget);
    return () => script?.removeEventListener("load", renderWidget);
  }, [turnstileSiteKey]);

  const resetTurnstile = () => {
    if (window.turnstile && turnstileWidgetIdRef.current) {
      window.turnstile.reset(turnstileWidgetIdRef.current);
    }
    setTurnstileToken("");
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { id, value } = e.target;
    setFormData(prev => ({ ...prev, [id]: value }));
  };

  const handleSocialClick = (platform: string, url: string) => {
    trackSocialClick(platform, url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.website) { setFormData(initialState); return; }
    if (isSubmitting) return;

    if (!turnstileSiteKey) {
      toast({ title: "Verifica sicurezza non configurata", description: "Contattaci via Instagram/Discord mentre sistemiamo il modulo." });
      return;
    }

    if (!turnstileToken) {
      toast({ title: "Verifica richiesta", description: "Completa il controllo anti-bot prima di inviare." });
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch('/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          requestType: formData.requestType,
          subject: formData.subject,
          message: formData.message,
          turnstileToken
        })
      });

      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json.success) {
        trackFormSubmit('contact', false);
        resetTurnstile();
        toast({ title: "Errore di invio", description: json.error || "Problema temporaneo." });
        return;
      }

      trackFormSubmit('contact', true);
      setFormData(initialState);
      resetTurnstile();
      toast({
        title: "Richiesta ricevuta",
        description: json.confirmationSent === false
          ? "La conferma automatica non è partita: non inviare di nuovo, abbiamo comunque ricevuto il messaggio."
          : formData.requestType === "build"
            ? "Controlla la tua email per il prossimo passo e il questionario preventivo."
            : "Ti abbiamo inviato una conferma via email. Ti risponderemo il prima possibile.",
      });
    } catch (err) {
      console.error('Network/contact error', err);
      trackFormSubmit('contact', false);
      resetTurnstile();
      toast({ title: "Errore di rete", description: "Riprova piu tardi." });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Obfuscate email to prevent spam harvesters
  const getEmail = () => {
    const user = "preventivi";
    const domain = "primebuild.website";
    return `${user}@${domain}`;
  };

  const contactInfo = [
    {
      icon: <FaEnvelope className="text-primary" />,
      title: "Email",
      value: getEmail(),
      isEmail: true
    },
    {
      icon: <FaMapMarkerAlt className="text-primary" />,
      title: "Sede",
      value: "Montegrotto Terme (PD), Italia"
    }
  ];

  const socialLinks = [
    {
      icon: <FaInstagram />,
      url: "https://www.instagram.com/prime_build_/",
      name: "Instagram"
    },
    {
      icon: <FaDiscord />,
      url: "https://discord.gg/ERUwSxE79q",
      name: "Discord"
    }
  ];

  return (
    <section id="contact" className="bg-[#050505] py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
            <AnimatedElement>
              <SectionHeader
                title="Parliamo del"
                highlight="tuo prossimo PC"
                subtitle="Inviaci un primo contatto. Per una nuova build riceverai via email il questionario per qualificare la richiesta e scegliere il livello di preventivo."
                alignment="left"
              />
              
              <form className="stack-y-6" onSubmit={handleSubmit}>
                {/* Honeypot field (hidden) */}
                <div style={{ position: 'absolute', left: '-9999px', top: '-9999px' }} aria-hidden="true">
                  <label htmlFor="website">Website</label>
                  <input id="website" type="text" value={formData.website} onChange={handleChange} tabIndex={-1} autoComplete="off" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-300 mb-1">
                    Verifica sicurezza
                  </label>
                  <div ref={turnstileRef} className="min-h-[65px]" />
                  {!turnstileSiteKey && (
                    <p className="text-xs text-red-400 mt-2">
                      Turnstile non configurato: imposta VITE_TURNSTILE_SITE_KEY in ambiente build.
                    </p>
                  )}
                </div>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <label htmlFor="name" className="block text-sm font-medium text-neutral-300 mb-1">
                      Nome
                    </label>
                    <input
                      type="text"
                      id="name"
                      value={formData.name}
                      onChange={handleChange}
                      placeholder="Il tuo nome"
                      aria-required="true"
                      className="w-full px-4 py-3 bg-neutral-800 border border-neutral-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary text-white"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="email" className="block text-sm font-medium text-neutral-300 mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      id="email"
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="La tua email"
                      aria-required="true"
                      className="w-full px-4 py-3 bg-neutral-800 border border-neutral-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary text-white"
                      required
                    />
                  </div>
                </div>
                
                <div>
                  <label htmlFor="requestType" className="block text-sm font-medium text-neutral-300 mb-1">
                    Di cosa hai bisogno?
                  </label>
                  <select
                    id="requestType"
                    value={formData.requestType}
                    onChange={handleChange}
                    aria-required="true"
                    className="w-full px-4 py-3 bg-neutral-800 border border-neutral-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary text-white"
                    required
                  >
                    <option value="" disabled>Scegli il tipo di richiesta</option>
                    <option value="build">Nuova build</option>
                    <option value="support">Riparazione o ottimizzazione</option>
                    <option value="other">Altro</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="subject" className="block text-sm font-medium text-neutral-300 mb-1">
                    Oggetto
                  </label>
                  <input
                    type="text"
                    id="subject"
                    value={formData.subject}
                    onChange={handleChange}
                    placeholder="Oggetto del messaggio"
                    aria-required="true"
                    className="w-full px-4 py-3 bg-neutral-800 border border-neutral-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary text-white"
                    required
                  />
                </div>
                
                <div>
                  <label htmlFor="message" className="block text-sm font-medium text-neutral-300 mb-1">
                    Messaggio
                  </label>
                  <textarea
                    id="message"
                    rows={4}
                    value={formData.message}
                    onChange={handleChange}
                    placeholder="Il tuo messaggio"
                    aria-required="true"
                    className="w-full px-4 py-3 bg-neutral-800 border border-neutral-700 rounded-md focus:outline-none focus:ring-2 focus:ring-primary text-white"
                    required
                  ></textarea>
                </div>
                
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="button-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? "Invio in corso..." : "Invia richiesta"}
                </button>
                <p className="text-xs text-neutral-400">
                  Inviando questo modulo, dichiari di aver letto la nostra{" "}
                  <Link href="/privacy/" className="text-primary underline underline-offset-2">informativa privacy</Link>{" "}
                  e acconsenti al trattamento dei dati forniti ai soli fini di ricontatto.
                </p>
              </form>
            </AnimatedElement>
            
            <AnimatedElement direction="right">
              <div className="surface-card h-full p-7 md:p-9">
                <h3 className="text-2xl font-bold font-montserrat mb-6">
                  Informazioni di <span className="text-primary">contatto</span>
                </h3>
                
                <div className="stack-y-6">
                  {contactInfo.map((item, index) => (
                    <div key={index} className="flex items-start">
                      <div className="bg-primary/10 p-3 rounded-lg mr-4">
                        {item.icon}
                      </div>
                      <div>
                        <h4 className="font-medium">{item.title}</h4>
                        <p className="text-neutral-400">{item.value}</p>
                      </div>
                    </div>
                  ))}
                  
                  <div className="pt-2">
                    <h4 className="font-medium mb-3 text-lg text-primary">Contattaci preferibilmente su:</h4>
                    <div className="flex flex-col stack-y-3">
                      {socialLinks.map((link, index) => (
                        <a
                          key={index}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleSocialClick(link.name, link.url)}
                          className="flex items-center rounded-xl border border-white/8 bg-white/[0.035] p-3 transition-colors hover:border-primary/30 hover:bg-primary/10"
                          aria-label={`Contattaci su ${link.name}`}
                        >
                          <div className="bg-primary/20 p-2 rounded-full mr-3" aria-hidden="true">
                            {link.icon}
                          </div>
                          <span className="font-medium">{link.name}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </AnimatedElement>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ContactSection;


