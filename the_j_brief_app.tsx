import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, collection, doc, onSnapshot, setDoc, addDoc, updateDoc } from 'firebase/firestore';

// Firebase config setup
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// API Key configuration
const API_KEY = "";
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${API_KEY}`;

// Knowledge Base constant
const KNOWLEDGE_BASE = `
USE THE FOLLOWING MAY 2026 KNOWLEDGE BASE AS YOUR ABSOLUTE SOURCE OF TRUTH:

MODULE 1: GAZA WAR & 2026 PEACE PARADIGM
- Oct 2023: The Gaza War began.
- April 2026: Phase 2 of President Donald Trump's "20-Point Plan" was implemented. A ceasefire took effect.
- Board of Peace (BoP): An international group that oversees Gaza.
- Demilitarization: Handled by the ISF (International Stabilization Force).

MODULE 2: OPERATION ROARING LION & REGIONAL SHIFTS
- Feb 28, 2026: A massive joint US-Israel military operation against Iran. 
- May 2026 De-escalation: President Trump postponed a major US military strike on Iran.
- Somaliland: Israel became the only nation to recognize Somaliland. 

MODULE 3: DOMESTIC CRISIS & GLOBAL THREATS
- Haredi Conscription: The Israeli government coalition collapsed in May 2026.
- Naval Blockade: On May 18, 2026, Israel's Navy stopped the "Global Sumud Flotilla".
- Iranian Proxy Threats: In May 2026, federal authorities arrested Al-Saadi for plotting to attack a New York synagogue.

Format your responses with standard paragraphs. Do not use markdown bullet points (*) or bold text (**) in your responses.
`;

export default function TheJBriefApp() {
  const [messages, setMessages] = useState([
    {
      role: 'model',
      text: "I am here if you need anything else."
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  
  const [showWelcomeModal, setShowWelcomeModal] = useState(true);
  const [showChat, setShowChat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false); 
  const [customRules, setCustomRules] = useState(`You are the "Study and Learn Agent" for an app called "The J-Brief", built to teach Jewish teenagers.
Your goal is to help them think for themselves and understand modern Israel.
Use very simple, everyday words. Speak at a 6th to 8th-grade reading level.
DO NOT use any Hebrew words or slang.
EVERY response you generate MUST be exactly two sentences long. No more, no less.
DO NOT end your response with a question. Instead, your final sentence must ALWAYS be: "I am here if you need anything else."`);

  const [user, setUser] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [folders, setFolders] = useState([]);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editingChatFolder, setEditingChatFolder] = useState(null);

  const [expandedChunk, setExpandedChunk] = useState(null);

  // --- States for Gamification / Stats ---
  const [userStats, setUserStats] = useState({ streak: 0, lastReadDate: null });
  const [hasReadToday, setHasReadToday] = useState(false);

  const dailyChunks = [
    { 
      id: 1, 
      icon: "🚢", 
      title: "Gaza Flotilla Stopped", 
      content: "Israel's Navy intercepted a pro-Palestinian activist flotilla in the Mediterranean attempting to break the Gaza blockade. Prime Minister Netanyahu noted the flotilla intended to support Hamas." 
    },
    { 
      id: 2, 
      icon: "🛡️", 
      title: "Synagogue Plot Thwarted", 
      content: "Federal prosecutors thwarted an Iranian-backed plot involving crypto to attack a New York synagogue and Jewish centers in LA and Arizona." 
    },
    { 
      id: 3, 
      icon: "🛑", 
      title: "Iran Strikes Paused", 
      content: "President Trump cancelled strikes on Iran after UAE and Qatari diplomats suggested a peace deal is near." 
    },
    { 
      id: 4, 
      icon: "🤝", 
      title: "Historic Somaliland Alliance", 
      content: "Israel welcomed its first ambassador from Somaliland, becoming the only nation to recognize their independence." 
    }
  ];

  // Initialize Firebase Auth
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (e) {
        console.error("Auth Error:", e);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  // Listen to Firestore Data (Chats, Folders, Stats)
  useEffect(() => {
    if (!user) return;
    
    // Listen to chats
    const chatsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'chats');
    const unsubscribeChats = onSnapshot(chatsRef, (snapshot) => {
      const fetchedSessions = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      fetchedSessions.sort((a, b) => b.updatedAt - a.updatedAt);
      setSessions(fetchedSessions);
    }, (err) => console.error("Firestore Error (Chats):", err));

    // Listen to folders
    const foldersRef = collection(db, 'artifacts', appId, 'users', user.uid, 'folders');
    const unsubscribeFolders = onSnapshot(foldersRef, (snapshot) => {
      const fetchedFolders = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      fetchedFolders.sort((a, b) => b.createdAt - a.createdAt);
      setFolders(fetchedFolders);
    }, (err) => console.error("Firestore Error (Folders):", err));

    // Listen to User Stats (for streaks)
    const statsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'stats');
    const unsubscribeStats = onSnapshot(statsRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setUserStats(data);
        
        // Check if they already read it today
        const todayStr = new Date().toDateString();
        if (data.lastReadDate === todayStr) {
          setHasReadToday(true);
        } else {
          setHasReadToday(false);
        }
      } else {
        // First time user, no stats yet
        setUserStats({ streak: 0, lastReadDate: null });
        setHasReadToday(false);
      }
    }, (err) => console.error("Firestore Error (Stats):", err));

    return () => {
      unsubscribeChats();
      unsubscribeFolders();
      unsubscribeStats();
    };
  }, [user]);

  // Function to Mark Brief as Read and Update Streak
  const handleMarkAsRead = async () => {
    if (!user || hasReadToday) return;

    try {
      const today = new Date();
      const todayStr = today.toDateString();
      
      let yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toDateString();

      let newStreak = 1; // Default to 1 if starting fresh or missed a day

      if (userStats.lastReadDate === yesterdayStr) {
        // They read yesterday, keep the streak going!
        newStreak = (userStats.streak || 0) + 1;
      } else if (userStats.lastReadDate === todayStr) {
        // Already read today, do nothing
        return;
      }

      const statsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'stats');
      await setDoc(statsRef, {
        streak: newStreak,
        lastReadDate: todayStr
      }, { merge: true });

    } catch (e) {
      console.error("Error saving streak:", e);
    }
  };

  // Helper to figure out which badge filter they get using the logo
  const getBadgeFilter = (streak) => {
    if (streak >= 7) return "sepia(1) hue-rotate(10deg) saturate(3) brightness(1.1) drop-shadow(0 0 8px rgba(250,204,21,0.8))"; // Gold
    if (streak >= 3) return "grayscale(1) brightness(1.3) drop-shadow(0 0 8px rgba(203,213,225,0.8))"; // Silver
    if (streak >= 1) return "sepia(1) hue-rotate(-30deg) saturate(2.5) brightness(0.8) drop-shadow(0 0 8px rgba(217,119,6,0.8))"; // Bronze
    return "grayscale(1) opacity(0.5)"; // Locked/Gray
  };

  const getBadgeName = (streak) => {
    if (streak >= 7) return "Gold Scholar";
    if (streak >= 3) return "Silver Reader";
    if (streak >= 1) return "Bronze Starter";
    return "No Badge Yet";
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !user) return;
    try {
      await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'folders'), {
        name: newFolderName.trim(),
        createdAt: Date.now()
      });
      setNewFolderName('');
      setIsCreatingFolder(false);
    } catch (e) {
      console.error("Error creating folder:", e);
    }
  };

  const handleMoveChat = async (chatId, folderId) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'chats', chatId), {
        folderId: folderId === 'none' ? null : folderId
      });
      setEditingChatFolder(null);
    } catch (e) {
      console.error("Error moving chat:", e);
    }
  };

  const handleNewChat = () => {
    setMessages([{ role: 'model', text: "I am here if you need anything else." }]);
    setCurrentSessionId(null);
    setShowChat(true);
    setShowSettings(false);
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const loadSession = (session) => {
    setMessages(session.messages);
    setCurrentSessionId(session.id);
    setShowChat(true);
    setShowSettings(false);
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const dismissWelcome = () => setShowWelcomeModal(false);

  const messagesEndRef = useRef(null);
  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  useEffect(() => scrollToBottom(), [messages]);

  const handleSendMessage = async () => {
    if (!inputText.trim()) return;

    const userMessage = inputText.trim();
    setInputText('');
    setError(null);
    
    const updatedMessages = [...messages, { role: 'user', text: userMessage }];
    setMessages(updatedMessages);
    setIsLoading(true);

    try {
      const apiContents = updatedMessages.map(msg => ({
        role: msg.role === 'model' ? 'model' : 'user',
        parts: [{ text: msg.text }]
      }));

      const fullSystemInstruction = `${customRules}\n\n${KNOWLEDGE_BASE}`;

      const payload = {
        contents: apiContents,
        systemInstruction: { parts: [{ text: fullSystemInstruction }] }
      };

      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) throw new Error(`API error: ${response.status} ${response.statusText}`);

      const result = await response.json();
      const candidate = result.candidates?.[0];

      if (candidate && candidate.content?.parts?.[0]?.text) {
        const modelReply = candidate.content.parts[0].text;
        const finalMessages = [...updatedMessages, { role: 'model', text: modelReply }];
        setMessages(finalMessages);

        if (user) {
          const chatsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'chats');
          if (currentSessionId) {
            await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'chats', currentSessionId), {
              messages: finalMessages,
              updatedAt: Date.now()
            });
          } else {
            const title = userMessage.substring(0, 25) + (userMessage.length > 25 ? '...' : '');
            const newDocRef = await addDoc(chatsRef, {
              title: title,
              messages: finalMessages,
              updatedAt: Date.now(),
              folderId: null
            });
            setCurrentSessionId(newDocRef.id);
          }
        }
      } else {
        throw new Error("Unexpected response format from API.");
      }
    } catch (err) {
      console.error("Error generating content:", err);
      setError("Sorry, I encountered an error while trying to respond. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const renderChatButton = (session) => (
    <div key={session.id} className="relative group flex items-center mt-1">
      {editingChatFolder === session.id ? (
        <select 
          className="w-full bg-white/60 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 text-xs rounded-xl px-2 py-2 border border-blue-300 dark:border-blue-500/50 outline-none"
          onChange={(e) => handleMoveChat(session.id, e.target.value)}
          defaultValue={session.folderId || "none"}
          onBlur={() => setEditingChatFolder(null)}
          autoFocus
        >
          <option value="none">No Project</option>
          {folders.map(f => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
      ) : (
        <>
          <button
            onClick={() => loadSession(session)}
            className={`flex-1 text-left px-4 py-2.5 text-sm rounded-2xl truncate transition-all ${
              currentSessionId === session.id 
                ? 'bg-white/60 dark:bg-white/10 shadow-md border border-white/40 dark:border-white/10 font-medium text-slate-900 dark:text-white' 
                : 'hover:bg-white/40 dark:hover:bg-white/5 text-slate-600 dark:text-slate-300 border border-transparent'
            }`}
          >
            {session.title || 'Untitled Chat'}
          </button>
          <button 
            onClick={() => setEditingChatFolder(session.id)}
            className="absolute right-2 p-1.5 opacity-0 group-hover:opacity-100 bg-slate-200/80 dark:bg-slate-700/80 rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 transition-all shadow-sm"
            title="Move to Project"
          >
            <svg className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path></svg>
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className={isDarkMode ? 'dark' : ''}>
      <div className="flex h-screen bg-gradient-to-br from-indigo-100 via-purple-50 to-blue-100 dark:from-slate-950 dark:via-indigo-950 dark:to-blue-950 font-sans text-slate-800 dark:text-slate-100 overflow-hidden selection:bg-blue-300/50 dark:selection:bg-blue-500/50 transition-colors duration-500 relative">
        
        {showWelcomeModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40 dark:bg-black/70 backdrop-blur-sm" onClick={dismissWelcome}></div>
            <div className="relative bg-white/60 dark:bg-slate-900/60 backdrop-blur-2xl rounded-[2rem] p-8 sm:p-10 shadow-2xl border border-white/50 dark:border-white/10 max-w-lg w-full text-center animate-message">
              <div className="w-20 h-20 mx-auto rounded-full flex items-center justify-center shadow-lg shadow-blue-500/30 mb-6 overflow-hidden border-2 border-white/50">
                 <img 
                    src="IMG_7565.JPG" 
                    alt="The Jew Brief Logo" 
                    className="w-full h-full object-cover"
                    onError={(e) => { e.target.onerror = null; e.target.src = 'https://placehold.co/100x100/blue/white?text=JB'; }}
                 />
              </div>
              <h2 className="text-3xl font-black text-slate-800 dark:text-white mb-4 tracking-tight">Welcome to The J-Brief</h2>
              <p className="text-slate-700 dark:text-slate-300 text-lg mb-6 leading-relaxed font-medium">
                Understand Israel and the Middle East in just 40 seconds a day. Easy to understand, real facts, and zero noise.
              </p>
              <div className="bg-white/40 dark:bg-black/20 rounded-xl p-4 mb-8 text-sm text-slate-600 dark:text-slate-400 font-medium text-left space-y-2 border border-white/30 dark:border-white/5 shadow-inner">
                <p>⏱️ <strong className="text-slate-800 dark:text-slate-200">40 Seconds:</strong> Get what you need to know, fast.</p>
                <p>🧠 <strong className="text-slate-800 dark:text-slate-200">Easy to Read:</strong> Built for teens, not college professors.</p>
                <p>🔥 <strong className="text-slate-800 dark:text-slate-200">Knowledge Streaks:</strong> Read daily to earn badges.</p>
              </div>
              <button 
                onClick={dismissWelcome}
                className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3.5 px-8 rounded-2xl transition-all shadow-lg hover:shadow-xl w-full active:scale-95 text-lg"
              >
                Let's Get Started
              </button>
            </div>
          </div>
        )}

        <style>{`
          @keyframes slideUpFade {
            from { opacity: 0; transform: translateY(15px); }
            to { opacity: 1; transform: translateY(0); }
          }
          .animate-message {
            animation: slideUpFade 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          }
          ::-webkit-scrollbar { width: 8px; }
          ::-webkit-scrollbar-track { background: transparent; }
          ::-webkit-scrollbar-thumb { background: rgba(156, 163, 175, 0.3); border-radius: 10px; }
          ::-webkit-scrollbar-thumb:hover { background: rgba(156, 163, 175, 0.5); }
        `}</style>

        {isSidebarOpen && (
          <div className="fixed inset-0 bg-black/20 dark:bg-black/60 z-20 md:hidden backdrop-blur-md transition-all" onClick={() => setIsSidebarOpen(false)} />
        )}

        <aside className={`fixed inset-y-0 left-0 transform ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:relative md:translate-x-0 w-64 bg-white/40 dark:bg-slate-900/40 backdrop-blur-2xl border-r border-white/50 dark:border-white/10 text-slate-800 dark:text-slate-200 flex flex-col z-30 transition-all duration-300 ease-out shadow-2xl`}>
          <div className="p-4 border-b border-white/30 dark:border-white/10">
            <button onClick={handleNewChat} className="w-full flex items-center justify-center space-x-2 bg-gradient-to-r from-blue-500/80 to-indigo-500/80 hover:from-blue-600/80 hover:to-indigo-600/80 text-white backdrop-blur-md border border-white/30 dark:border-white/10 shadow-lg shadow-blue-500/20 py-2.5 px-4 rounded-2xl transition-all active:scale-95">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
              <span className="font-semibold tracking-wide">New Chat</span>
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2 px-2">Past Chats</div>
              {sessions.filter(s => !s.folderId).length === 0 ? (
                <div className="text-sm text-slate-500 dark:text-slate-400 px-2 italic">No uncategorized chats.</div>
              ) : (
                sessions.filter(s => !s.folderId).map(session => renderChatButton(session))
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2 px-2">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Projects</div>
                <button onClick={() => setIsCreatingFolder(!isCreatingFolder)} className="p-1 rounded-md hover:bg-white/40 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 transition-colors" title="Add Project Folder">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
                </button>
              </div>

              {isCreatingFolder && (
                <div className="mb-3 px-2 flex flex-col space-y-2">
                  <input type="text" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="Project Name..." className="w-full bg-white/50 dark:bg-slate-800/50 backdrop-blur-md text-xs rounded-xl px-3 py-2 outline-none border border-white/50 dark:border-slate-700 text-slate-800 dark:text-slate-200 shadow-inner" autoFocus />
                  <div className="flex space-x-2">
                    <button onClick={handleCreateFolder} className="flex-1 bg-blue-500/80 text-white text-xs py-1.5 rounded-lg hover:bg-blue-600/80 transition-colors">Save</button>
                    <button onClick={() => setIsCreatingFolder(false)} className="flex-1 bg-slate-300/50 dark:bg-slate-700/50 text-slate-700 dark:text-slate-300 text-xs py-1.5 rounded-lg hover:bg-slate-400/50 transition-colors">Cancel</button>
                  </div>
                </div>
              )}

              {folders.map(folder => (
                <div key={folder.id} className="mb-3">
                  <div className="px-2 py-1.5 flex items-center space-x-2 text-slate-700 dark:text-slate-300 font-semibold text-sm">
                    <svg className="w-4 h-4 text-indigo-500/80" fill="currentColor" viewBox="0 0 20 20"><path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z"></path></svg>
                    <span className="truncate">{folder.name}</span>
                  </div>
                  <div className="pl-3 border-l-2 border-indigo-200/50 dark:border-indigo-800/50 ml-3 space-y-1">
                    {sessions.filter(s => s.folderId === folder.id).length === 0 ? (
                      <div className="text-xs text-slate-400 dark:text-slate-500 italic py-1">Empty project</div>
                    ) : (
                      sessions.filter(s => s.folderId === folder.id).map(session => renderChatButton(session))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          
          {user && (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400 border-t border-white/30 dark:border-white/10 space-y-3">
              <div>User ID: <span className="font-mono bg-white/30 dark:bg-black/30 px-2 py-1 rounded-lg">{user.uid.substring(0,6)}...</span></div>
            </div>
          )}
        </aside>

        <div className="flex-1 flex flex-col min-w-0 h-screen relative">
          
          <header className="bg-white/30 dark:bg-slate-900/30 backdrop-blur-2xl border-b border-white/50 dark:border-white/10 text-slate-800 dark:text-slate-100 py-4 px-4 sm:px-6 z-10 flex items-center justify-between shrink-0 shadow-sm transition-colors">
            <div className="flex items-center space-x-3">
              <button onClick={() => setIsSidebarOpen(true)} className="md:hidden p-1.5 rounded-xl bg-white/20 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/10 backdrop-blur-md">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
              </button>
              <div className="w-10 h-10 relative flex items-center justify-center hidden sm:flex backdrop-blur-md rounded-full shadow-inner overflow-hidden border border-white/50">
                 <img 
                    src="IMG_7565.JPG" 
                    alt="The Jew Brief Logo" 
                    className="w-full h-full object-cover"
                    onError={(e) => { e.target.onerror = null; e.target.src = 'https://placehold.co/100x100/blue/white?text=JB'; }}
                 />
              </div>
              <h1 onClick={() => { setShowChat(false); setShowSettings(false); }} className="text-2xl font-black tracking-tight cursor-pointer hover:opacity-70 transition-opacity bg-clip-text text-transparent bg-gradient-to-r from-blue-700 to-indigo-700 dark:from-blue-400 dark:to-indigo-300 drop-shadow-sm" title="Return to Home">
                The J-Brief
              </h1>
            </div>
            
            <div className="flex items-center space-x-3 sm:space-x-4">
              
              {/* STREAK BADGE DISPLAY USING UPLOADED LOGO */}
              <div className="flex items-center space-x-1.5 bg-white/40 dark:bg-black/30 backdrop-blur-md border border-white/50 dark:border-white/10 px-3 py-1.5 rounded-2xl shadow-sm" title={`Current Streak: ${userStats.streak} days`}>
                <img 
                  src="IMG_7565.JPG" 
                  alt="Badge" 
                  className="w-5 h-5 rounded-full transition-all duration-500 object-cover"
                  style={{ filter: getBadgeFilter(userStats.streak) }}
                  onError={(e) => { e.target.onerror = null; e.target.style.display = 'none'; }}
                />
                <span className="text-sm font-black text-slate-800 dark:text-slate-100">{userStats.streak}</span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 ml-1 hidden sm:inline tracking-wide">DAYS</span>
              </div>

              <button onClick={() => { setShowSettings(!showSettings); setShowChat(false); }} className="p-2.5 rounded-2xl bg-white/30 dark:bg-slate-800/40 backdrop-blur-md border border-white/50 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-slate-700/50 transition-all shadow-sm active:scale-95" title="AI Settings">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
              </button>
              
              <button onClick={() => setIsDarkMode(!isDarkMode)} className="p-2.5 rounded-2xl bg-white/30 dark:bg-slate-800/40 backdrop-blur-md border border-white/50 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-slate-700/50 transition-all shadow-sm active:scale-95" title="Toggle Theme">
                {isDarkMode ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
                )}
              </button>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 relative transition-colors z-0">
            {showSettings ? (
              <div className="max-w-3xl mx-auto mt-4 sm:mt-8 animate-message">
                 <div className="bg-white/40 dark:bg-slate-900/40 backdrop-blur-2xl rounded-[2.5rem] p-8 shadow-[0_8px_32px_0_rgba(31,38,135,0.15)] dark:shadow-[0_8px_32px_0_rgba(0,0,0,0.5)] border border-white/60 dark:border-white/10 relative overflow-hidden transition-all">
                    <div className="relative z-10">
                      <h2 className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-white mb-6 tracking-tight drop-shadow-sm">AI Response Settings</h2>
                      <p className="text-slate-600 dark:text-slate-300 mb-4 font-medium">Edit the rules below to change how the AI talks.</p>
                      
                      <textarea
                        className="w-full bg-white/50 dark:bg-slate-800/50 backdrop-blur-md border border-white/60 dark:border-white/10 text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 rounded-2xl py-4 px-5 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 shadow-inner transition-colors font-medium text-sm sm:text-base h-48 mb-6"
                        value={customRules}
                        onChange={(e) => setCustomRules(e.target.value)}
                      />
                      <button onClick={() => { setShowSettings(false); setShowChat(true); }} className="bg-gradient-to-r from-emerald-500/90 to-teal-600/90 hover:from-emerald-600/90 hover:to-teal-700/90 backdrop-blur-md border border-white/30 dark:border-white/10 active:scale-95 text-white font-bold py-3 px-8 rounded-2xl transition-all shadow-lg hover:shadow-xl text-lg w-full sm:w-auto transform tracking-wide">
                         Save & Return to Chat
                      </button>
                    </div>
                 </div>
              </div>
            ) : !showChat ? (
              <div className="max-w-2xl mx-auto mt-10 sm:mt-16 animate-message">
                 <div className="bg-white/40 dark:bg-slate-900/40 backdrop-blur-2xl rounded-[2.5rem] p-8 sm:p-12 shadow-[0_8px_32px_0_rgba(31,38,135,0.15)] dark:shadow-[0_8px_32px_0_rgba(0,0,0,0.5)] border border-white/60 dark:border-white/10 text-center relative overflow-hidden transition-all">
                    
                    <div className="absolute top-[-50px] left-[-50px] w-48 h-48 bg-blue-400/30 dark:bg-blue-600/30 rounded-full mix-blend-multiply filter blur-3xl opacity-70 animate-pulse"></div>
                    <div className="absolute bottom-[-50px] right-[-50px] w-48 h-48 bg-purple-400/30 dark:bg-purple-600/30 rounded-full mix-blend-multiply filter blur-3xl opacity-70 animate-pulse" style={{ animationDelay: '2s' }}></div>

                    <div className="relative z-10">
                      <span className="inline-block bg-white/50 dark:bg-black/40 backdrop-blur-md text-indigo-700 dark:text-indigo-300 text-xs sm:text-sm px-5 py-2 rounded-full font-bold uppercase tracking-widest mb-6 border border-white/50 dark:border-white/10 shadow-sm">
                        Today's Brief
                      </span>
                      <h2 className="text-3xl sm:text-4xl font-black text-slate-800 dark:text-white mb-6 tracking-tight drop-shadow-sm">Tuesday Update</h2>
                      
                      {/* Drill-Down Chunks Section */}
                      <div className="text-left mb-8 space-y-3">
                        {dailyChunks.map((chunk) => (
                          <div key={chunk.id} className="bg-white/20 dark:bg-black/20 rounded-2xl border border-white/30 dark:border-white/5 shadow-inner overflow-hidden transition-all duration-200">
                            <button onClick={() => setExpandedChunk(expandedChunk === chunk.id ? null : chunk.id)} className="w-full flex items-center justify-between p-4 focus:outline-none hover:bg-white/10 dark:hover:bg-white/5 transition-colors">
                              <div className="flex items-center space-x-3">
                                <span className="text-xl">{chunk.icon}</span>
                                <span className="font-bold text-slate-800 dark:text-slate-100 text-[15px] sm:text-base">{chunk.title}</span>
                              </div>
                              <svg className={`w-5 h-5 text-slate-500 transition-transform duration-200 ${expandedChunk === chunk.id ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path>
                              </svg>
                            </button>
                            
                            {expandedChunk === chunk.id && (
                              <div className="px-4 pb-4 pt-1 animate-message">
                                <div className="h-px w-full bg-slate-300/30 dark:bg-slate-700/30 mb-3"></div>
                                <p className="text-slate-700 dark:text-slate-300 text-sm sm:text-base leading-relaxed font-medium">
                                  {chunk.content}
                                </p>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Read Button & AI Chat Button */}
                      <div className="flex flex-col sm:flex-row items-center justify-center space-y-3 sm:space-y-0 sm:space-x-4">
                        
                        <button 
                          onClick={handleMarkAsRead}
                          disabled={hasReadToday}
                          className={`w-full sm:w-auto font-bold py-3.5 px-8 rounded-2xl transition-all border ${
                            hasReadToday 
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed'
                            : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 active:scale-95 backdrop-blur-md'
                          }`}
                        >
                          {hasReadToday ? '✓ Brief Read Today' : 'Mark as Read (+1 Streak)'}
                        </button>

                        <button 
                           onClick={() => setShowChat(true)}
                           className="bg-gradient-to-r from-blue-500/90 to-indigo-600/90 hover:from-blue-600/90 hover:to-indigo-700/90 backdrop-blur-md border border-white/30 dark:border-white/10 active:scale-95 text-white font-bold py-3.5 px-10 rounded-2xl transition-all shadow-[0_4px_15px_rgba(79,70,229,0.3)] hover:shadow-[0_8px_25px_rgba(79,70,229,0.4)] text-lg w-full sm:w-auto transform tracking-wide"
                        >
                           Discuss with AI
                        </button>
                      <div className="mt-6 text-sm text-slate-500 dark:text-slate-400 font-medium flex items-center space-x-2">
                        <span>Current Rank:</span> 
                        <span className="font-bold" style={{ filter: getBadgeFilter(userStats.streak) }}>
                          {getBadgeName(userStats.streak)}
                        </span>
                      </div>
                    </div>
                 </div>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6">
                {messages.map((msg, index) => (
                  <div key={index} className={`flex animate-message ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] sm:max-w-[75%] rounded-[1.5rem] px-5 py-4 shadow-lg backdrop-blur-md border ${msg.role === 'user' ? 'bg-gradient-to-br from-blue-500/80 to-indigo-600/80 border-white/30 dark:border-white/10 text-white rounded-br-sm' : 'bg-white/40 dark:bg-slate-800/40 border-white/60 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-bl-sm'}`}>
                      <div className="whitespace-pre-wrap leading-relaxed text-[15.5px] font-medium font-serif tracking-wide">{msg.text}</div>
                    </div>
                  </div>
                ))}
                {isLoading && (
                  <div className="flex justify-start animate-message">
                    <div className="bg-white/40 dark:bg-slate-800/40 backdrop-blur-md border border-white/60 dark:border-white/10 rounded-[1.5rem] rounded-bl-sm px-6 py-5 shadow-lg flex items-center space-x-2.5">
                      <div className="w-2.5 h-2.5 bg-indigo-500/80 dark:bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                      <div className="w-2.5 h-2.5 bg-indigo-500/80 dark:bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                      <div className="w-2.5 h-2.5 bg-indigo-500/80 dark:bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                    </div>
                  </div>
                )}
                {error && (
                  <div className="flex justify-center animate-message">
                    <div className="bg-red-500/20 backdrop-blur-md text-red-700 dark:text-red-300 px-5 py-3 rounded-2xl text-sm border border-red-500/30 flex items-center space-x-3 shadow-lg">
                       <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                       <span className="font-semibold">{error}</span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} className="h-4" />
              </div>
            )}
          </main>

          {showChat && (
            <footer className="bg-white/30 dark:bg-slate-900/40 backdrop-blur-2xl border-t border-white/50 dark:border-white/10 p-4 shrink-0 shadow-[0_-8px_30px_-1px_rgba(0,0,0,0.1)] dark:shadow-[0_-8px_30px_-1px_rgba(0,0,0,0.3)] animate-message transition-colors relative z-10">
              <div className="max-w-3xl mx-auto flex items-end space-x-3">
                <div className="relative flex-1">
                  <textarea value={inputText} onChange={(e) => { setInputText(e.target.value); e.target.style.height = 'inherit'; e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`; }} onKeyDown={handleKeyDown} disabled={isLoading} className="w-full bg-white/50 dark:bg-slate-800/50 backdrop-blur-md border border-white/60 dark:border-white/10 text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 rounded-[1.5rem] py-3.5 px-5 pr-12 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-transparent resize-none overflow-hidden shadow-inner transition-colors font-medium font-serif tracking-wide" placeholder="Ask a question..." rows="1" style={{ minHeight: '54px' }} />
                </div>
                <button onClick={handleSendMessage} disabled={isLoading || !inputText.trim()} className={`flex items-center justify-center h-[54px] w-[54px] rounded-[1.5rem] transition-all backdrop-blur-md border border-white/30 dark:border-white/10 ${isLoading || !inputText.trim() ? 'bg-white/30 dark:bg-slate-800/30 text-slate-400 dark:text-slate-500 cursor-not-allowed' : 'bg-gradient-to-br from-blue-500/90 to-indigo-600/90 text-white hover:from-blue-600/90 hover:to-indigo-700/90 shadow-[0_4px_15px_rgba(79,70,229,0.3)] active:scale-95'}`} aria-label="Send message">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className="w-5 h-5 ml-0.5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 19V5m0 0l-7 7m7-7l7 7" /></svg>
                </button>
              </div>
              <div className="text-center mt-3">
                 <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold tracking-wide">AI can make mistakes. Consider verifying important information.</span>
              </div>
            </footer>
          )}
        </div>
      </div>
    </div>
  );
}