'use client';

import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import {
  UserAgent,
  Registerer,
  RegistererState,
  Inviter,
  Invitation,
  Session,
  SessionState,
  URI,
} from 'sip.js';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export type SipRegistrationStatus = 'DISCONNECTED' | 'CONNECTING' | 'REGISTERED' | 'FAILED' | 'SECONDARY_TAB';
export type ActiveCallState = 'IDLE' | 'INCOMING' | 'DIALING' | 'ACTIVE' | 'HELD';

export interface IncomingCustomerInfo {
  found: boolean;
  customer?: {
    id: string;
    name: string;
    mobileNumber: string;
    customerCompany?: string;
    totalCalls: number;
    lastInteractionAt?: string;
    assignedAgent?: { user?: { fullName: string } };
    notes?: Array<{ id: string; content: string; createdAt: string }>;
  };
}

interface SoftphoneContextValue {
  registrationStatus: SipRegistrationStatus;
  callState: ActiveCallState;
  remoteNumber: string;
  remoteName: string;
  callDurationSec: number;
  isMuted: boolean;
  isHeld: boolean;
  micPermission: 'granted' | 'denied' | 'prompt' | 'unknown';
  audioInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
  selectedInputId: string;
  selectedOutputId: string;
  customerInfo: IncomingCustomerInfo | null;
  extensionNumber: string | null;
  errorMessage: string | null;
  setSelectedInputId: (id: string) => void;
  setSelectedOutputId: (id: string) => void;
  dial: (target: string) => Promise<void>;
  answer: () => Promise<void>;
  reject: () => Promise<void>;
  hangup: () => Promise<void>;
  toggleMute: () => void;
  toggleHold: () => Promise<void>;
  sendDtmf: (digit: string) => void;
  blindTransfer: (targetExtension: string) => Promise<void>;
  reconnectSip: () => Promise<void>;
}

const SoftphoneContext = createContext<SoftphoneContextValue | null>(null);

export function SoftphoneProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [registrationStatus, setRegistrationStatus] = useState<SipRegistrationStatus>('DISCONNECTED');
  const [callState, setCallState] = useState<ActiveCallState>('IDLE');
  const [remoteNumber, setRemoteNumber] = useState('');
  const [remoteName, setRemoteName] = useState('');
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isHeld, setIsHeld] = useState(false);
  const [micPermission, setMicPermission] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedInputId, setSelectedInputId] = useState('');
  const [selectedOutputId, setSelectedOutputId] = useState('');
  const [customerInfo, setCustomerInfo] = useState<IncomingCustomerInfo | null>(null);
  const [extensionNumber, setExtensionNumber] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const uaRef = useRef<UserAgent | null>(null);
  const registererRef = useRef<Registerer | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const tabIdRef = useRef<string>(typeof crypto !== 'undefined' ? crypto.randomUUID() : String(Date.now()));
  const isLeaderRef = useRef<boolean>(true);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Enumerate audio devices & check mic permissions
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((status) => {
        setMicPermission(status.state as any);
        status.onchange = () => setMicPermission(status.state as any);
      })
      .catch(() => {});

    navigator.mediaDevices
      ?.enumerateDevices()
      .then((devices) => {
        setAudioInputs(devices.filter((d) => d.kind === 'audioinput'));
        setAudioOutputs(devices.filter((d) => d.kind === 'audiooutput'));
      })
      .catch(() => {});
  }, []);

  // Multi-tab BroadcastChannel leader lock to prevent duplicate ringing
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('augnexis-softphone-lock');
    channel.postMessage({ type: 'CLAIM_CHECK', tabId: tabIdRef.current });

    channel.onmessage = (ev) => {
      if (ev.data?.type === 'CLAIM_CHECK' && isLeaderRef.current) {
        channel.postMessage({ type: 'LEADER_ACTIVE', tabId: tabIdRef.current });
      } else if (ev.data?.type === 'LEADER_ACTIVE' && ev.data.tabId !== tabIdRef.current) {
        isLeaderRef.current = false;
        setRegistrationStatus('SECONDARY_TAB');
      }
    };

    return () => channel.close();
  }, []);

  // Call duration timer
  useEffect(() => {
    if (callState === 'ACTIVE' || callState === 'HELD') {
      timerRef.current = setInterval(() => setCallDurationSec((s) => s + 1), 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setCallDurationSec(0);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callState]);

  const attachRemoteMedia = useCallback(
    (session: Session) => {
      const pc = (session.sessionDescriptionHandler as any)?.peerConnection as RTCPeerConnection | undefined;
      if (!pc) return;
      const stream = new MediaStream();
      pc.getReceivers().forEach((receiver) => {
        if (receiver.track) stream.addTrack(receiver.track);
      });
      if (!remoteAudioRef.current) {
        remoteAudioRef.current = new Audio();
        remoteAudioRef.current.autoplay = true;
      }
      remoteAudioRef.current.srcObject = stream;
      if (selectedOutputId && typeof (remoteAudioRef.current as any).setSinkId === 'function') {
        (remoteAudioRef.current as any).setSinkId(selectedOutputId).catch(() => {});
      }
      remoteAudioRef.current.play().catch(() => {});
    },
    [selectedOutputId],
  );

  const wireSessionLifecycle = useCallback(
    (session: Session) => {
      sessionRef.current = session;
      session.stateChange.addListener((state) => {
        if (state === SessionState.Established) {
          setCallState('ACTIVE');
          attachRemoteMedia(session);
        } else if (state === SessionState.Terminated) {
          setCallState('IDLE');
          setIsMuted(false);
          setIsHeld(false);
          setRemoteNumber('');
          setRemoteName('');
          setCustomerInfo(null);
          sessionRef.current = null;
        }
      });
    },
    [attachRemoteMedia],
  );

  const lookupCaller = useCallback(async (phone: string) => {
    try {
      const info = await apiFetch<IncomingCustomerInfo>(`/customers/lookup/${encodeURIComponent(phone)}`);
      setCustomerInfo(info);
    } catch {
      setCustomerInfo({ found: false });
    }
  }, []);

  const connectSip = useCallback(async () => {
    if (!user || !isLeaderRef.current) return;
    setErrorMessage(null);
    setRegistrationStatus('CONNECTING');

    try {
      const creds = await apiFetch<any>('/auth/sip-credentials');
      if (!creds?.provisioned) {
        setRegistrationStatus('DISCONNECTED');
        return;
      }

      setExtensionNumber(creds.extension);
      const sipDomain = process.env.NEXT_PUBLIC_SIP_DOMAIN || 'localhost';
      const wssUrl = process.env.NEXT_PUBLIC_SIP_WSS_URL || 'wss://localhost:8089/ws';
      const stunUrl = process.env.NEXT_PUBLIC_STUN_URL || 'stun:localhost:3478';
      const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;

      const iceServers: RTCIceServer[] = [{ urls: stunUrl }];
      if (turnUrl) {
        iceServers.push({
          urls: turnUrl,
          username: process.env.NEXT_PUBLIC_TURN_USERNAME || 'augnexis_turn',
          credential: process.env.NEXT_PUBLIC_TURN_PASSWORD || '',
        });
      }

      if (uaRef.current) {
        await uaRef.current.stop().catch(() => {});
      }

      const uri = UserAgent.makeURI(`sip:${creds.username}@${sipDomain}`);
      if (!uri) throw new Error('Invalid SIP URI');

      const ua = new UserAgent({
        uri,
        authorizationUsername: creds.username,
        authorizationPassword: creds.password,
        displayName: creds.displayName,
        transportOptions: { server: wssUrl },
        sessionDescriptionHandlerFactoryOptions: {
          peerConnectionConfiguration: { iceServers },
        },
        delegate: {
          onInvite: (invitation: Invitation) => {
            const callerNum = invitation.remoteIdentity.uri.user || 'Unknown';
            const callerDisp = invitation.remoteIdentity.displayName || callerNum;
            setRemoteNumber(callerNum);
            setRemoteName(callerDisp);
            setCallState('INCOMING');
            wireSessionLifecycle(invitation);
            lookupCaller(callerNum);

            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('Incoming Call — Augnexis Cloud Connect', {
                body: `${callerDisp} (${callerNum})`,
              });
            }
          },
        },
      });

      const registerer = new Registerer(ua);
      registerer.stateChange.addListener((state) => {
        if (state === RegistererState.Registered) {
          setRegistrationStatus('REGISTERED');
          setErrorMessage(null);
        } else if (state === RegistererState.Unregistered) {
          setRegistrationStatus('DISCONNECTED');
        }
      });

      await ua.start();
      await registerer.register();

      uaRef.current = ua;
      registererRef.current = registerer;
    } catch (err) {
      setRegistrationStatus('FAILED');
      setErrorMessage((err as Error).message || 'SIP WebRTC registration failed');
    }
  }, [user, wireSessionLifecycle, lookupCaller]);

  useEffect(() => {
    if (user) {
      connectSip();
    }
    return () => {
      registererRef.current?.unregister().catch(() => {});
      uaRef.current?.stop().catch(() => {});
    };
  }, [user, connectSip]);

  const dial = async (target: string) => {
    if (!uaRef.current || registrationStatus !== 'REGISTERED') {
      setErrorMessage('Softphone is not registered with Asterisk WSS');
      return;
    }
    const sipDomain = process.env.NEXT_PUBLIC_SIP_DOMAIN || 'localhost';
    const targetUri = UserAgent.makeURI(`sip:${target.trim()}@${sipDomain}`);
    if (!targetUri) return;

    const inviter = new Inviter(uaRef.current, targetUri, {
      sessionDescriptionHandlerOptions: {
        constraints: {
          audio: selectedInputId ? { deviceId: { exact: selectedInputId } } : true,
          video: false,
        },
      },
    });
    setRemoteNumber(target.trim());
    setRemoteName(target.trim());
    setCallState('DIALING');
    wireSessionLifecycle(inviter);
    lookupCaller(target.trim());
    await inviter.invite();
  };

  const answer = async () => {
    const session = sessionRef.current;
    if (!session || !(session instanceof Invitation)) return;
    await session.accept({
      sessionDescriptionHandlerOptions: {
        constraints: {
          audio: selectedInputId ? { deviceId: { exact: selectedInputId } } : true,
          video: false,
        },
      },
    });
  };

  const reject = async () => {
    const session = sessionRef.current;
    if (!session || !(session instanceof Invitation)) return;
    await session.reject();
    setCallState('IDLE');
  };

  const hangup = async () => {
    const session = sessionRef.current;
    if (!session) return;
    if (session.state === SessionState.Established) {
      await session.bye();
    } else if (session instanceof Inviter) {
      await session.cancel();
    } else if (session instanceof Invitation) {
      await session.reject();
    }
  };

  const toggleMute = () => {
    const session = sessionRef.current;
    if (!session) return;
    const pc = (session.sessionDescriptionHandler as any)?.peerConnection as RTCPeerConnection | undefined;
    if (!pc) return;
    const nextMuted = !isMuted;
    pc.getSenders().forEach((sender) => {
      if (sender.track && sender.track.kind === 'audio') {
        sender.track.enabled = !nextMuted;
      }
    });
    setIsMuted(nextMuted);
  };

  const toggleHold = async () => {
    const session = sessionRef.current;
    if (!session) return;
    const nextHold = !isHeld;
    await session.invite({
      sessionDescriptionHandlerModifiers: [
        (desc: RTCSessionDescriptionInit) => {
          if (desc.sdp) {
            desc.sdp = nextHold
              ? desc.sdp.replace(/a=sendrecv/g, 'a=sendonly')
              : desc.sdp.replace(/a=sendonly/g, 'a=sendrecv');
          }
          return Promise.resolve(desc);
        },
      ],
    });
    setIsHeld(nextHold);
    setCallState(nextHold ? 'HELD' : 'ACTIVE');
  };

  const sendDtmf = (digit: string) => {
    const session = sessionRef.current;
    if (!session || session.state !== SessionState.Established) return;
    session.info({
      requestOptions: {
        body: {
          contentDisposition: 'render',
          contentType: 'application/dtmf-relay',
          content: `Signal=${digit}\r\nDuration=160`,
        },
      },
    });
  };

  const blindTransfer = async (targetExtension: string) => {
    const session = sessionRef.current;
    if (!session || session.state !== SessionState.Established) return;
    const sipDomain = process.env.NEXT_PUBLIC_SIP_DOMAIN || 'localhost';
    const targetUri: URI | undefined = UserAgent.makeURI(`sip:${targetExtension}@${sipDomain}`);
    if (!targetUri) return;
    await session.refer(targetUri);
  };

  return (
    <SoftphoneContext.Provider
      value={{
        registrationStatus,
        callState,
        remoteNumber,
        remoteName,
        callDurationSec,
        isMuted,
        isHeld,
        micPermission,
        audioInputs,
        audioOutputs,
        selectedInputId,
        selectedOutputId,
        customerInfo,
        extensionNumber,
        errorMessage,
        setSelectedInputId,
        setSelectedOutputId,
        dial,
        answer,
        reject,
        hangup,
        toggleMute,
        toggleHold,
        sendDtmf,
        blindTransfer,
        reconnectSip: connectSip,
      }}
    >
      {children}
    </SoftphoneContext.Provider>
  );
}

export function useSoftphone() {
  const ctx = useContext(SoftphoneContext);
  if (!ctx) throw new Error('useSoftphone must be used inside SoftphoneProvider');
  return ctx;
}
