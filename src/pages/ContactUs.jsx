import React, { useState } from 'react';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { ArrowLeft, Headphones, Heart, Mail, MessageCircle, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useNavigate } from 'react-router-dom';
import { toast } from '@/components/ui/use-toast';

const ContactUs = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    toast({
      title: t('s4.legal.contact.toastTitle'),
      description: t('s4.legal.contact.toastDesc'),
    });
    setFormData({ name: '', email: '', subject: '', message: '' });
  };

  return (
    <>
      <Helmet>
        <title>{t('s4.legal.contact.metaTitle')}</title>
        <meta name="description" content={t('s4.legal.contact.metaDesc')} />
      </Helmet>

      <div
        dir={i18n.dir()}
        className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50"
      >
        <header className="bg-white/80 backdrop-blur-md border-b border-pink-100 sticky top-0 z-40">
          <div className="container mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => navigate('/')}>
                <ArrowLeft className="w-5 h-5 me-2" />
                {t('s4.legal.common.back')}
              </Button>
              <div className="flex items-center gap-2">
                <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
                <span className="text-xl font-bold gradient-text">
                  {t('s4.legal.common.brand')}
                </span>
              </div>
              <div className="w-20" />
            </div>
          </div>
        </header>

        <div className="container mx-auto px-4 py-12">
          <div className="max-w-4xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center mb-12"
            >
              <h1 className="text-4xl font-bold mb-4">
                {t('s4.legal.contact.heroLead')}{' '}
                <span className="gradient-text">{t('s4.legal.contact.heroAccent')}</span>
              </h1>
              <p className="text-xl text-gray-600">{t('s4.legal.contact.heroSubtitle')}</p>
            </motion.div>

            <div className="grid md:grid-cols-2 gap-8">
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 }}
              >
                <div className="card-gradient p-8 rounded-3xl shadow-lg h-full">
                  <h2 className="text-2xl font-bold mb-6">{t('s4.legal.contact.infoHeading')}</h2>

                  <div className="space-y-6">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 flex items-center justify-center flex-shrink-0">
                        <Mail className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <div className="font-semibold mb-1">{t('s4.legal.contact.emailLabel')}</div>
                        <div className="text-gray-600">support@getfamo.com</div>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-500 flex items-center justify-center flex-shrink-0">
                        <MessageCircle className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <div className="font-semibold mb-1">
                          {t('s4.legal.contact.liveChatLabel')}
                        </div>
                        <div className="text-gray-600">
                          {t('s4.legal.contact.liveChatHours')}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 p-6 bg-gradient-to-r from-rose-100 to-pink-100 rounded-2xl space-y-3">
                    <h3 className="font-semibold mb-2">
                      {t('s4.legal.contact.quickResponseTitle')}
                    </h3>
                    <p className="text-sm text-gray-700">
                      {t('s4.legal.contact.quickResponseDesc')}
                    </p>
                    <Button
                      type="button"
                      onClick={() => navigate('/support')}
                      data-testid="contact-open-support-center"
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-2 rounded-xl"
                    >
                      <Headphones className="w-4 h-4" />
                      <span>
                        {String(i18n.language || '').startsWith('ar')
                          ? 'فتح مركز الدعم الذكي والتذاكر'
                          : 'Open AI Support Center & Tickets'}
                      </span>
                    </Button>
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 }}
              >
                <form onSubmit={handleSubmit} className="card-gradient p-8 rounded-3xl shadow-lg">
                  <h2 className="text-2xl font-bold mb-6">{t('s4.legal.contact.formHeading')}</h2>

                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="name">{t('s4.legal.contact.nameField')}</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="email">{t('s4.legal.contact.emailField')}</Label>
                      <Input
                        id="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="subject">{t('s4.legal.contact.subjectField')}</Label>
                      <Input
                        id="subject"
                        value={formData.subject}
                        onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="message">{t('s4.legal.contact.messageField')}</Label>
                      <Textarea
                        id="message"
                        rows={5}
                        value={formData.message}
                        onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                        required
                      />
                    </div>

                    <Button type="submit" className="w-full btn-gradient text-white">
                      <Send className="w-4 h-4 me-2" />
                      {t('s4.legal.contact.submitButton')}
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default ContactUs;
