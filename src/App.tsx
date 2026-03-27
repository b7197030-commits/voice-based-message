/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef } from "react";
import { GoogleGenAI, Modality } from "@google/genai";
import { 
  Mic, 
  Square, 
  Copy, 
  Check, 
  Volume2, 
  Languages, 
  Briefcase, 
  MessageCircle, 
  FileText,
  Loader2,
  Trash2
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

// Types
type ConversionMode = "original" | "professional" | "casual" | "summary" | "translate";

interface Message {
  id: string;
  original: string;
  converted: string;
  mode: ConversionMode;
  timestamp: Date;
}

export default function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedMode, setSelectedMode] = useState<ConversionMode>("professional");
  const [targetLanguage, setTargetLanguage] = useState("Spanish");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Initialize Gemini
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
        await processAudio(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Microphone access denied. Please enable permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
  };

  const processAudio = async (blob: Blob) => {
    setIsProcessing(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64Data = (reader.result as string).split(",")[1];
        
        // 1. Transcribe
        const transcriptionResponse = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [
            {
              parts: [
                { text: "Transcribe this audio accurately. Only return the transcribed text, nothing else." },
                { inlineData: { data: base64Data, mimeType: "audio/webm" } }
              ]
            }
          ]
        });

        const text = transcriptionResponse.text || "";
        if (text.trim()) {
          await convertMessage(text, selectedMode);
        }
      };
    } catch (err) {
      console.error("Processing error:", err);
    } finally {
      setIsProcessing(false);
    }
  };

  const convertMessage = async (text: string, mode: ConversionMode) => {
    setIsProcessing(true);
    try {
      let prompt = "";
      switch (mode) {
        case "professional":
          prompt = "Convert this spoken message into a professional, polite email or business message. Maintain the core meaning but improve grammar and tone.";
          break;
        case "casual":
          prompt = "Convert this spoken message into a friendly, casual text message for a friend. Use emojis if appropriate.";
          break;
        case "summary":
          prompt = "Summarize this spoken message into a concise bullet point or short sentence.";
          break;
        case "translate":
          prompt = `Translate this spoken message into ${targetLanguage}. Return only the translation.`;
          break;
        default:
          prompt = "Return the text as is, but fix any obvious transcription errors.";
      }

      const conversionResponse = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `${prompt}\n\nMessage: "${text}"`,
      });

      const convertedText = conversionResponse.text || text;

      const newMessage: Message = {
        id: Math.random().toString(36).substring(7),
        original: text,
        converted: convertedText,
        mode,
        timestamp: new Date(),
      };

      setMessages(prev => [newMessage, ...prev]);
    } catch (err) {
      console.error("Conversion error:", err);
    } finally {
      setIsProcessing(false);
    }
  };

  const playAudio = async (text: string, id: string) => {
    if (isPlaying) return;
    setIsPlaying(id);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Kore" },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const audioBlob = await fetch(`data:audio/wav;base64,${base64Audio}`).then(r => r.blob());
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        audio.onended = () => {
          setIsPlaying(null);
          URL.revokeObjectURL(audioUrl);
        };
        audio.play();
      }
    } catch (err) {
      console.error("TTS error:", err);
      setIsPlaying(null);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const deleteMessage = (id: string) => {
    setMessages(prev => prev.filter(m => m.id !== id));
  };

  return (
    <div className="min-h-screen bg-[#151619] text-[#E6E6E6] font-sans selection:bg-[#F27D26] selection:text-white">
      {/* Header */}
      <header className="border-b border-white/10 p-6 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-[#F27D26] rounded-lg flex items-center justify-center shadow-[0_0_20px_rgba(242,125,38,0.3)]">
            <Mic className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">VoxConvert</h1>
            <p className="text-xs text-white/40 uppercase tracking-widest font-mono">Voice Intelligence System</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex bg-white/5 rounded-full p-1 border border-white/10">
            {[
              { id: "professional", icon: Briefcase, label: "Pro" },
              { id: "casual", icon: MessageCircle, label: "Casual" },
              { id: "summary", icon: FileText, label: "Sum" },
              { id: "translate", icon: Languages, label: "Trans" },
            ].map((mode) => (
              <button
                key={mode.id}
                onClick={() => setSelectedMode(mode.id as ConversionMode)}
                className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-sm transition-all ${
                  selectedMode === mode.id 
                    ? "bg-[#F27D26] text-white shadow-lg" 
                    : "text-white/60 hover:text-white hover:bg-white/5"
                }`}
              >
                <mode.icon size={14} />
                <span className="hidden sm:inline">{mode.label}</span>
              </button>
            ))}
          </div>
          {selectedMode === "translate" && (
            <select 
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-[#F27D26] transition-colors"
            >
              <option value="Spanish">Spanish</option>
              <option value="French">French</option>
              <option value="German">German</option>
              <option value="Japanese">Japanese</option>
              <option value="Chinese">Chinese</option>
            </select>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 space-y-8">
        {/* Recording Area */}
        <section className="relative flex flex-col items-center justify-center py-12 bg-white/5 rounded-3xl border border-white/10 overflow-hidden">
          {/* Animated Background Rings */}
          <AnimatePresence>
            {isRecording && (
              <>
                <motion.div 
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1.5, opacity: 0.1 }}
                  exit={{ scale: 2, opacity: 0 }}
                  transition={{ repeat: Infinity, duration: 2 }}
                  className="absolute w-64 h-64 border-2 border-[#F27D26] rounded-full"
                />
                <motion.div 
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1.8, opacity: 0.05 }}
                  exit={{ scale: 2.5, opacity: 0 }}
                  transition={{ repeat: Infinity, duration: 2, delay: 0.5 }}
                  className="absolute w-64 h-64 border-2 border-[#F27D26] rounded-full"
                />
              </>
            )}
          </AnimatePresence>

          <div className="relative z-10 flex flex-col items-center gap-6">
            <button
              onClick={isRecording ? stopRecording : startRecording}
              disabled={isProcessing}
              className={`w-24 h-24 rounded-full flex items-center justify-center transition-all duration-500 ${
                isRecording 
                  ? "bg-red-500 shadow-[0_0_40px_rgba(239,68,68,0.4)] scale-110" 
                  : "bg-[#F27D26] hover:scale-105 shadow-[0_0_40px_rgba(242,125,38,0.3)]"
              } ${isProcessing ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {isProcessing ? (
                <Loader2 className="w-10 h-10 text-white animate-spin" />
              ) : isRecording ? (
                <Square className="w-10 h-10 text-white fill-white" />
              ) : (
                <Mic className="w-10 h-10 text-white" />
              )}
            </button>
            <div className="text-center">
              <h2 className="text-lg font-medium">
                {isProcessing ? "Processing Speech..." : isRecording ? "Listening..." : "Tap to Speak"}
              </h2>
              <p className="text-sm text-white/40 mt-1">
                {isRecording ? "Transcribing in real-time" : "Convert your voice to any format"}
              </p>
            </div>
          </div>
        </section>

        {/* Messages List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between px-2">
            <h3 className="text-xs font-mono uppercase tracking-widest text-white/40">Recent Conversions</h3>
            <span className="text-[10px] font-mono text-white/20">{messages.length} Total</span>
          </div>

          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="group bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-white/20 transition-all"
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-white/60">
                      {msg.mode === "professional" && <Briefcase size={16} />}
                      {msg.mode === "casual" && <MessageCircle size={16} />}
                      {msg.mode === "summary" && <FileText size={16} />}
                      {msg.mode === "translate" && <Languages size={16} />}
                    </div>
                    <div>
                      <span className="text-xs font-mono text-white/40 uppercase tracking-wider">
                        {msg.mode} Mode
                      </span>
                      <p className="text-[10px] text-white/20">
                        {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button 
                      onClick={() => playAudio(msg.converted, msg.id)}
                      className={`p-2 rounded-lg hover:bg-white/10 transition-colors ${isPlaying === msg.id ? "text-[#F27D26]" : "text-white/40"}`}
                      title="Listen"
                    >
                      {isPlaying === msg.id ? <Loader2 size={16} className="animate-spin" /> : <Volume2 size={16} />}
                    </button>
                    <button 
                      onClick={() => copyToClipboard(msg.converted, msg.id)}
                      className="p-2 rounded-lg hover:bg-white/10 text-white/40 hover:text-white transition-colors"
                      title="Copy"
                    >
                      {copiedId === msg.id ? <Check size={16} className="text-green-500" /> : <Copy size={16} />}
                    </button>
                    <button 
                      onClick={() => deleteMessage(msg.id)}
                      className="p-2 rounded-lg hover:bg-white/10 text-white/40 hover:text-red-400 transition-colors"
                      title="Delete"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="bg-black/20 rounded-xl p-3 border border-white/5">
                    <p className="text-sm text-white/80 leading-relaxed">
                      {msg.converted}
                    </p>
                  </div>
                  <div className="flex items-start gap-2 px-1">
                    <span className="text-[10px] font-mono text-white/20 mt-1 uppercase">Original:</span>
                    <p className="text-[11px] text-white/30 italic line-clamp-2">
                      "{msg.original}"
                    </p>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {messages.length === 0 && !isProcessing && (
            <div className="text-center py-20 border-2 border-dashed border-white/5 rounded-3xl">
              <Mic className="w-12 h-12 text-white/10 mx-auto mb-4" />
              <p className="text-white/20 font-medium">No conversions yet</p>
              <p className="text-xs text-white/10 mt-1">Your voice history will appear here</p>
            </div>
          )}
        </section>
      </main>

      {/* Footer Info */}
      <footer className="max-w-4xl mx-auto p-6 mt-12 border-t border-white/5 flex flex-col sm:flex-row justify-between items-center gap-4 text-[10px] font-mono text-white/20 uppercase tracking-[0.2em]">
        <div className="flex items-center gap-4">
          <span>Status: Operational</span>
          <span className="w-1 h-1 bg-green-500 rounded-full animate-pulse" />
        </div>
        <div>Powered by Gemini AI Intelligence</div>
        <div className="flex items-center gap-4">
          <span>Latency: 1.2s</span>
          <span>Encrypted Session</span>
        </div>
      </footer>
    </div>
  );
}
