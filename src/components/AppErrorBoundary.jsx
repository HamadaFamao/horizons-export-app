import React from 'react';
import i18n from '@/i18n';

export default class AppErrorBoundary extends React.Component {
  constructor(p) {
    super(p);
    this.state = { hasError: false, err: null, lng: i18n.language };
    this.handleLangChange = this.handleLangChange.bind(this);
  }

  static getDerivedStateFromError(err) {
    return { hasError: true, err };
  }

  componentDidMount() {
    i18n.on('languageChanged', this.handleLangChange);
  }

  componentWillUnmount() {
    i18n.off('languageChanged', this.handleLangChange);
  }

  handleLangChange(lng) {
    if (this.state.hasError) {
      this.setState({ lng });
    }
  }

  componentDidCatch(err, info) {
    console.error('App crash:', err, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir={i18n.dir()}
          style={{
            padding: 24,
            margin: 'auto',
            maxWidth: '800px',
            fontFamily: 'sans-serif',
            backgroundColor: '#fff5f5',
            border: '1px solid #fecaca',
            borderRadius: '8px',
          }}
        >
          <h2
            style={{
              color: '#b91c1c',
              borderBottom: '1px solid #fecaca',
              paddingBottom: '8px',
            }}
          >
            {i18n.t('s4.system.errorBoundary.title')}
          </h2>
          <p>{i18n.t('s4.system.errorBoundary.description')}</p>
          <details
            style={{
              marginTop: '16px',
              background: '#fee2e2',
              padding: '8px',
              borderRadius: '4px',
            }}
          >
            <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>
              {i18n.t('s4.system.errorBoundary.detailsSummary')}
            </summary>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
                marginTop: '8px',
                background: '#fff',
                padding: '8px',
                borderRadius: '4px',
                border: '1px solid #fecaca',
              }}
            >
              {String(this.state.err)}
            </pre>
          </details>
        </div>
      );
    }
    return this.props.children;
  }
}
