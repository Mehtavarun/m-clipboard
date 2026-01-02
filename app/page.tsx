'use client';

import { useState, useEffect, useRef, ChangeEvent } from 'react';
import io, { Socket } from 'socket.io-client';

interface CryptoMeta {
  iv?: string;
  salt?: string;
  isEncrypted?: boolean;
}

interface FilePayload extends CryptoMeta {
  type: 'file';
  name: string;
  mime: string;
  data: File | ArrayBuffer | string;
  timestamp?: number;
}

interface TextPayload extends CryptoMeta {
  type: 'text';
  content: string;
  timestamp?: number;
}

type Payload = FilePayload | TextPayload;

let socket: Socket;

const IconCopy = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
  </svg>
);

const IconTrash = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"></polyline>
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
  </svg>
);

const IconPaperclip = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
  </svg>
);

const IconSend = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="22" y1="2" x2="11" y2="13"></line>
    <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
  </svg>
);

const IconLogOut = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
    <polyline points="16 17 21 12 16 7"></polyline>
    <line x1="21" y1="12" x2="9" y2="12"></line>
  </svg>
);

export default function Home() {
  const [step, setStep] = useState<'entry' | 'channel'>('entry');
  const [roomName, setRoomName] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [status, setStatus] = useState<string>('Disconnected');
  const [clipText, setClipText] = useState<string>('');
  const [history, setHistory] = useState<Payload[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string>('');
  
  const historyEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem('secureHistory');
    if (saved) {
      try { setHistory(JSON.parse(saved)); } catch (e) { }
    }

    socket = io({ path: '/socket.io' });

    socket.on('connect', () => setStatus('Connected'));
    
    socket.on('room_joined', () => {
      setStep('channel');
      setStatus('Secured');
      if (Notification.permission !== "granted") Notification.requestPermission();
    });
    
    socket.on('error_msg', (msg: string) => alert(msg));
    
    socket.on('incoming_data', async (payload: Payload) => {
      payload.timestamp = Date.now();
      
      if (payload.isEncrypted) {
        setStatus("Decrypting...");
        try {
          if (payload.type === 'text') {
            const decryptedText = await decryptText(payload.content, payload.iv!, payload.salt!, password);
            payload.content = decryptedText; 
          } 
          else if (payload.type === 'file' && !(typeof payload.data === 'string')) {
             const decryptedBuffer = await decryptFile(payload.data as ArrayBuffer, payload.iv!, payload.salt!, password);
             payload.data = decryptedBuffer; 
          }
        } catch (e) {
          setStatus("Decryption Error");
          if (payload.type === 'text') payload.content = "Error: Unable to decrypt";
          else payload.data = "Error: Unable to decrypt";
        }
      }

      addToHistory(payload);
      
      if (document.visibilityState === 'visible') {
        if (payload.type === 'text') setStatus("New Item in History");
      } else {
        const title = payload.type === 'file' ? 'File Received' : 'Message Received';
        new Notification(title).onclick = () => window.focus();
      }
    });

    return () => { if (socket) socket.disconnect(); };
  }, [password]); 

  useEffect(() => {
    localStorage.setItem('secureHistory', JSON.stringify(history));
    setTimeout(() => {
        historyEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  }, [history]);

  const handleJoin = () => socket.emit('join_room', { roomName, password });
  const handleCreate = () => socket.emit('create_room', { roomName, password });

  const handleLeave = () => {
    if (socket) {
      socket.disconnect();
      socket.connect();
    }
    setStep('entry');
    setRoomName('');
    setPassword('');
    setStatus('Disconnected');
  };

  const handleBroadcast = async () => {
    if (!password) return alert("Access Key Required");

    if (fileInputRef.current?.files && fileInputRef.current.files.length > 0) {
      const file = fileInputRef.current.files[0];
      setStatus("Encrypting file...");

      const buffer = await file.arrayBuffer();
      const { ciphertext, iv, salt } = await encryptFile(buffer, password);

      const filePayload: FilePayload = { 
        type: 'file', 
        name: file.name, 
        mime: file.type, 
        data: ciphertext,
        timestamp: Date.now(),
        isEncrypted: true,
        iv, salt
      };

      setStatus("Sending file...");
      socket.emit('copy_data', filePayload);
      addToHistory({ ...filePayload, data: 'File sent', isEncrypted: false });
      
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
        setFileName('');
      }
    
    } else if (clipText) {
      setStatus("Encrypting message...");
      const { ciphertext, iv, salt } = await encryptText(clipText, password);

      const payload: TextPayload = { 
        type: 'text', 
        content: ciphertext, 
        timestamp: Date.now(),
        isEncrypted: true,
        iv, salt
      };

      socket.emit('copy_data', payload);
      addToHistory({ ...payload, content: clipText, isEncrypted: false });
      setClipText('');
      setStatus("Message sent");
    }
  };

  const deleteItem = (index: number) => {
    setHistory(prev => prev.filter((_, i) => i !== index));
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
          setFileName(e.target.files[0].name);
      }
  };

  const addToHistory = (item: Payload) => {
    setHistory(prev => {
        const newState = [...prev, item];
        if (newState.length > 20) return newState.slice(newState.length - 20);
        return newState;
    }); 
  };

  const handleCopy = async (text: string) => {
    try {
        await navigator.clipboard.writeText(text);
        setStatus("Copied to clipboard");
    } catch (err) {
        setStatus("Copy failed");
    }
  };

  const handleDownload = (payload: FilePayload) => {
      if (typeof payload.data === 'string') return; 

      const blob = new Blob([payload.data as ArrayBuffer], { type: payload.mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = payload.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setStatus("File downloaded");
  };
  
  const styles = {
    page: {
      height: '100dvh',
      background: '#121212',
      color: '#E0E0E0',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      display: 'flex',
      flexDirection: 'column' as const,
      overflow: 'hidden'
    },
    entryContainer: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        width: '100%'
    },
    entryCard: {
        width: '100%',
        maxWidth: '400px',
        background: '#1E1E1E',
        borderRadius: '12px',
        padding: '40px',
        border: '1px solid #333',
        boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
    },
    header: {
        flexShrink: 0,
        height: '60px',
        background: '#1E1E1E',
        borderBottom: '1px solid #333',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 20px',
    },
    headerTitle: {
        fontSize: '16px',
        fontWeight: '600',
        color: '#FFFFFF',
    },
    headerStatus: {
        fontSize: '12px',
        color: '#888',
        marginRight: '15px'
    },
    historyArea: {
        flex: 1, 
        overflowY: 'auto' as const,
        display: 'flex',
        flexDirection: 'column' as const,
        minHeight: 0
    },
    inputArea: {
        flexShrink: 0,
        background: '#1E1E1E',
        borderTop: '1px solid #333',
        padding: '20px',
        display: 'flex',
        justifyContent: 'center'
    },
    inputWrapper: {
        width: '100%',
        maxWidth: '800px',
    },
    label: {
      display: 'block',
      fontSize: '12px',
      fontWeight: '600',
      color: '#AAA',
      marginBottom: '8px',
      marginTop: '15px'
    },
    input: {
      width: '100%',
      padding: '12px 16px',
      background: '#2C2C2C',
      border: '1px solid #444',
      borderRadius: '8px',
      color: '#FFF',
      fontSize: '14px',
      outline: 'none',
    },
    buttonPrimary: {
      width: '100%',
      padding: '12px',
      background: '#3B82F6',
      color: '#FFF',
      border: 'none',
      borderRadius: '8px',
      fontSize: '14px',
      fontWeight: '600',
      cursor: 'pointer',
      marginTop: '15px'
    },
    buttonSecondary: {
      width: '100%',
      padding: '12px',
      background: '#2C2C2C',
      color: '#DDD',
      border: '1px solid #444',
      borderRadius: '8px',
      fontSize: '14px',
      fontWeight: '600',
      cursor: 'pointer',
      marginTop: '10px'
    },
    slackContainer: {
        background: '#2C2C2C',
        border: '1px solid #444',
        borderRadius: '8px',
        padding: '12px',
        display: 'flex',
        flexDirection: 'column' as const,
        position: 'relative' as const,
    },
    slackTextArea: {
        background: 'transparent',
        border: 'none',
        color: '#FFF',
        fontSize: '14px',
        outline: 'none',
        resize: 'none' as const,
        minHeight: '40px',
        marginBottom: '40px',
        width: '100%',
        fontFamily: 'inherit'
    },
    slackToolbar: {
        position: 'absolute' as const,
        bottom: '10px',
        left: '10px',
        right: '10px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center'
    },
    clipButton: {
        cursor: 'pointer',
        color: '#AAA',
        display: 'flex',
        alignItems: 'center',
        padding: '5px',
        borderRadius: '50%',
        background: 'transparent',
        border: 'none'
    },
    sendButton: {
        cursor: 'pointer',
        color: '#10B981',
        background: 'rgba(16, 185, 129, 0.1)',
        border: 'none',
        borderRadius: '50%',
        width: '36px',
        height: '36px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
    },
    doorBtn: {
        background: 'none',
        border: 'none',
        color: '#888',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        padding: '8px',
        borderRadius: '4px',
        transition: 'background 0.2s'
    }
  };

  return (
    <div style={styles.page}>
        <style dangerouslySetInnerHTML={{__html: `
            /* Hide Next.js Dev Indicator */
            div[data-nextjs-toast] { display: none !important; }
            nextjs-portal { display: none !important; }

            /* Scrollbar */
            ::-webkit-scrollbar { width: 8px; }
            ::-webkit-scrollbar-track { background: #121212; }
            ::-webkit-scrollbar-thumb { background: #333; border-radius: 4px; }
            ::-webkit-scrollbar-thumb:hover { background: #555; }
        `}} />

        {step === 'entry' ? (
          <div style={styles.entryContainer}>
            <div style={styles.entryCard}>
                <h2 style={{...styles.headerTitle, textAlign: 'center', fontSize: '20px', marginBottom: '20px'}}>Secure Link</h2>
                <label style={styles.label}>Channel Name</label>
                <input onChange={(e) => setRoomName(e.target.value)} style={styles.input} placeholder="e.g. MySharedSpace" autoComplete="off"/>
                <label style={styles.label}>Access Key</label>
                <input type="password" onChange={(e) => setPassword(e.target.value)} style={styles.input} placeholder="••••••••"/>
                <button onClick={handleJoin} style={styles.buttonPrimary}>Connect</button>
                <button onClick={handleCreate} style={styles.buttonSecondary}>Create New</button>
            </div>
          </div>
        ) : (
          <>
            {/* HEADER */}
            <div style={styles.header}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <span style={styles.headerTitle}>Clipboard</span>
                    <span style={{ fontSize: '12px', background: '#252525', padding: '4px 8px', borderRadius: '4px', color: '#888' }}>#{roomName}</span>
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center' }}>
                    <span style={styles.headerStatus}>{status}</span>
                    <button onClick={handleLeave} style={styles.doorBtn} title="Log Out">
                        <IconLogOut />
                    </button>
                </div>
            </div>

            {/* HISTORY (STRIPED) */}
            <div style={styles.historyArea}>
                {/* Spacer forces items to bottom but allows scrolling up */}
                <div style={{ flexGrow: 1 }} />
                
                {history.length === 0 && (
                    <div style={{ textAlign: 'center', color: '#333', padding: '40px' }}>
                        Channel is empty. Secure communications start here.
                    </div>
                )}

                {history.map((item, i) => (
                    <HistoryItem 
                        key={item.timestamp || i} 
                        item={item} 
                        index={i}
                        onCopy={() => handleCopy(item.type === 'file' ? item.name : item.content)}
                        onDelete={() => deleteItem(i)}
                        onDownload={() => item.type === 'file' && handleDownload(item)}
                    />
                ))}
                <div ref={historyEndRef} />
            </div>

            {/* INPUT */}
            <div style={styles.inputArea}>
                <div style={styles.inputWrapper}>
                    <div style={styles.slackContainer}>
                        <textarea 
                            value={clipText} 
                            onChange={(e) => setClipText(e.target.value)} 
                            style={styles.slackTextArea} 
                            placeholder="type here...." 
                        />
                        <input type="file" id="fileUpload" ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileSelect}/>
                        
                        <div style={styles.slackToolbar}>
                            <label 
                                htmlFor="fileUpload" 
                                style={{ ...styles.clipButton, color: fileName ? '#10B981' : '#AAA' }} 
                                title="Attach File"
                            >
                                <IconPaperclip />
                                {fileName && <span style={{fontSize: '11px', marginLeft: '8px'}}>{fileName}</span>}
                            </label>
                            <button onClick={handleBroadcast} style={styles.sendButton} title="Send">
                                <IconSend />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
          </>
        )}
    </div>
  );
}

function HistoryItem({ item, index, onCopy, onDelete, onDownload }: { item: Payload, index: number, onCopy: () => void, onDelete: () => void, onDownload: () => void }) {
    const [expanded, setExpanded] = useState(false);

    // Darker: #121212 (Background)
    // Item A: #1E1E1E (Dark Grey)
    // Item B: #2A2A2A (Distinct Lighter Grey)
    const bgColor = index % 2 === 0 ? '#1E1E1E' : '#2A2A2A';

    const containerStyle = {
        background: bgColor,
        padding: '15px 20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        maxWidth: '100%',
        borderBottom: '1px solid #121212'
    };

    const contentStyle = {
        flex: 1,
        marginRight: '15px',
        cursor: 'pointer',
        overflow: 'hidden'
    };

    const textStyle = {
        fontSize: '14px',
        color: '#E0E0E0',
        lineHeight: '1.5',
        wordBreak: 'break-all' as const, 
        ...(expanded ? {} : {
            whiteSpace: 'nowrap' as const,
            overflow: 'hidden',
            textOverflow: 'ellipsis'
        })
    };

    const metaStyle = {
        fontSize: '11px',
        color: '#888',
        marginTop: '6px'
    };

    const btnIconStyle = {
        background: 'transparent',
        border: 'none',
        color: '#666',
        cursor: 'pointer',
        padding: '6px',
        borderRadius: '4px',
        display: 'flex'
    };

    const displayText = item.type === 'file' ? `📄 ${item.name}` : item.content;

    const formattedDate = new Date(item.timestamp || 0).toLocaleString(undefined, {
        month: 'short', 
        day: 'numeric',
        hour: '2-digit', 
        minute: '2-digit', 
        second: '2-digit'
    });

    return (
        <div style={containerStyle}>
            <div style={contentStyle} onClick={() => item.type === 'file' ? onDownload() : setExpanded(!expanded)} title="Click to expand">
                <div style={textStyle}>{displayText}</div>
                <div style={metaStyle}>{formattedDate}</div>
            </div>

            <div style={{ display: 'flex', gap: '4px' }}>
                <button 
                    onClick={(e) => { e.stopPropagation(); onCopy(); }} 
                    style={btnIconStyle} 
                    title="Copy"
                    onMouseOver={(e) => e.currentTarget.style.color = '#FFF'}
                    onMouseOut={(e) => e.currentTarget.style.color = '#666'}
                >
                    <IconCopy />
                </button>
                
                <button 
                    onClick={(e) => { e.stopPropagation(); onDelete(); }} 
                    style={btnIconStyle} 
                    title="Delete"
                    onMouseOver={(e) => e.currentTarget.style.color = '#EF4444'}
                    onMouseOut={(e) => e.currentTarget.style.color = '#666'}
                >
                    <IconTrash />
                </button>
            </div>
        </div>
    );
}

async function deriveKey(password: string, salt: Uint8Array) {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveKey"]
  );
  return window.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 100000, hash: "SHA-256" },
    keyMaterial, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}

async function encryptText(text: string, password: string) {
  const enc = new TextEncoder();
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text));
  return { ciphertext: ab2b64(encrypted), iv: ab2b64(iv), salt: ab2b64(salt) };
}

async function decryptText(ciphertextB64: string, ivB64: string, saltB64: string, password: string) {
  const salt = b642ab(saltB64);
  const iv = b642ab(ivB64);
  const ciphertext = b642ab(ciphertextB64);
  const key = await deriveKey(password, salt);
  const decrypted = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(decrypted);
}

async function encryptFile(buffer: ArrayBuffer, password: string) {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, buffer);
  return { ciphertext: encrypted, iv: ab2b64(iv), salt: ab2b64(salt) };
}

async function decryptFile(encryptedBuffer: ArrayBuffer, ivB64: string, saltB64: string, password: string) {
  const salt = b642ab(saltB64);
  const iv = b642ab(ivB64);
  const key = await deriveKey(password, salt);
  return await window.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, encryptedBuffer);
}

function ab2b64(buf: ArrayBuffer | Uint8Array) {
  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return window.btoa(binary);
}

function b642ab(base64: string) {
  const binary_string = window.atob(base64);
  const len = binary_string.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary_string.charCodeAt(i);
  return bytes;
}