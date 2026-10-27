import React from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';

export default function HardwareDeploymentModal({ onSelect }) {
  const { t } = useTranslation();

  return (
    <div className="flow-modal-overlay" role="dialog" aria-modal="true">
      <div className="flow-modal-card">
        <div className="flow-modal-icon-wrap" style={{ background: '#dcfce7', color: '#166534' }}>
          <Icon name="sensor" size={26} />
        </div>

        <span className="step-tracker-pill flow-modal-pill" style={{ background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0' }}>
          <Icon name="sensor" size={13} /> {t('step_1_detect', { defaultValue: '1 DETECT: HARDWARE SETUP' })}
        </span>

        <h2 className="flow-modal-title">
          {t('hw_prompt_title', { defaultValue: 'Is your hardware deployed and ready to connect?' })}
        </h2>

        <p className="flow-modal-desc">
          {t('hw_prompt_desc', {
            defaultValue: 'If your CropGuard IoT sensor is installed in the field, connect it via Bluetooth now to stream micro-climate telemetry. Otherwise, you can proceed with satellite agromet weather.',
          })}
        </p>

        <div className="flow-modal-actions">
          <button
            type="button"
            className="btn btn-primary flow-modal-btn flow-modal-btn-primary"
            onClick={() => onSelect(true)}
          >
            <Icon name="sensor" size={18} /> {t('hw_ready_yes', { defaultValue: 'Yes, Hardware is Ready →' })}
          </button>

          <button
            type="button"
            className="btn btn-secondary flow-modal-btn flow-modal-btn-secondary"
            onClick={() => onSelect(false)}
          >
            {t('hw_ready_no', { defaultValue: 'No, Use Agromet Weather Only' })}
          </button>
        </div>
      </div>
    </div>
  );
}
