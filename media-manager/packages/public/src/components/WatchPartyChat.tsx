import { useState, useRef, useEffect } from 'react';
import type { WatchPartyChatMessage } from '../types';

interface WatchPartyChatProps {
  messages: WatchPartyChatMessage[];
  onSendMessage: (content: string) => Promise<boolean>;
  isDisabled?: boolean;
  currentUserId?: number;
}

export function WatchPartyChat({
  messages,
  onSendMessage,
  isDisabled = false,
  currentUserId,
}: WatchPartyChatProps) {
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isSending || isDisabled) return;

    setIsSending(true);
    const success = await onSendMessage(input.trim());
    if (success) {
      setInput('');
    }
    setIsSending(false);
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 rounded-lg">
      {/* Header */}
      <div className="px-4 py-3 border-b border-gray-800">
        <h3 className="text-sm font-medium text-white">Party Chat</h3>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <p className="text-gray-500 text-sm text-center">No messages yet. Say hi!</p>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.userId === currentUserId ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[85%] rounded-lg px-3 py-2 ${
                  msg.userId === currentUserId
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-800 text-gray-100'
                }`}
              >
                {msg.userId !== currentUserId && (
                  <p className="text-xs font-medium text-purple-400 mb-1">
                    {msg.username}
                  </p>
                )}
                <p className="text-sm break-words">{msg.content}</p>
              </div>
              <span className="text-[10px] text-gray-500 mt-1 px-1">
                {formatTime(msg.createdAt)}
              </span>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-gray-800">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isDisabled ? 'Chat disabled' : 'Type a message...'}
            disabled={isDisabled || isSending}
            maxLength={500}
            className="flex-1 bg-gray-800 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending || isDisabled}
            className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}
