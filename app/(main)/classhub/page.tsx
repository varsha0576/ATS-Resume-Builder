"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";

type Reply = {
  name: string;
  text: string;
};

type MediaItem = {
  key: string;
  name: string;
  type: string;
};

type Post = {
  id: string;
  author: string;
  subject: string;
  body: string;
  media: MediaItem[];
  replies: Reply[];
  created: string;
};

type Student = {
  name: string;
  section: string;
};

type Timetable = {
  headers: string[];
  rows: string[][];
};

const timetables: Record<string, Timetable> = {};

const postKey = (studentSection: string) =>
  `classhubPosts_${studentSection}`;

const getPosts = (studentSection: string): Post[] => {
  try {
    return JSON.parse(localStorage.getItem(postKey(studentSection)) || "[]");
  } catch {
    return [];
  }
};

const savePosts = (studentSection: string, nextPosts: Post[]) => {
  localStorage.setItem(postKey(studentSection), JSON.stringify(nextPosts));
};

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("ClassHubFiles", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveFile(key: string, file: File): Promise<void> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("files", "readwrite");
    transaction.objectStore("files").put(file, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function getFile(key: string): Promise<File | undefined> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction("files").objectStore("files").get(key);
    request.onsuccess = () => resolve(request.result as File | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function deleteFile(key: string): Promise<void> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("files", "readwrite");
    transaction.objectStore("files").delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

function MediaPreview({ item }: { item: MediaItem }) {
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    let objectUrl: string | undefined;
    let active = true;

    getFile(item.key).then((file) => {
      if (!active || !file) return;
      objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item.key]);

  if (!url) return null;
  if (item.type.startsWith("image/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={item.name} className="max-h-44 max-w-full rounded-lg" />
    );
  }
  if (item.type.startsWith("audio/")) {
    return <audio controls src={url} className="max-w-full" />;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="rounded-lg bg-slate-100 px-3 py-2 text-blue-700"
    >
      {item.name}
    </a>
  );
}

export default function ClassHubPage() {
  const [student, setStudent] = useState<Student | null>(null);
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [view, setView] = useState<"discussions" | "timetable">("discussions");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    const saved = sessionStorage.getItem("classhubStudent");
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as Student;
      setStudent(parsed);
      setPosts(getPosts(parsed.section));
    } catch {
      sessionStorage.removeItem("classhubStudent");
    }
  }, []);

  useEffect(() => {
    if (student) setPosts(getPosts(student.section));
  }, [student]);

  const joinClass = () => {
    if (!name.trim() || !section.trim()) {
      alert("Enter your name and section number.");
      return;
    }
    const nextStudent = { name: name.trim(), section: section.trim() };
    sessionStorage.setItem("classhubStudent", JSON.stringify(nextStudent));
    setStudent(nextStudent);
  };

  const leaveClass = () => {
    sessionStorage.removeItem("classhubStudent");
    setStudent(null);
    setView("discussions");
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    setSelectedFiles((current) => [
      ...current,
      ...Array.from(event.target.files || []),
    ]);
  };

  const submitPost = async (event: FormEvent) => {
    event.preventDefault();
    if (!student) return;
    if (!body.trim() && selectedFiles.length === 0) return;

    const media: MediaItem[] = [];
    for (const file of selectedFiles) {
      const key = crypto.randomUUID();
      await saveFile(key, file);
      media.push({ key, name: file.name, type: file.type });
    }

    const nextPost: Post = {
      id: crypto.randomUUID(),
      author: student.name,
      subject: subject.trim(),
      body: body.trim(),
      media,
      replies: [],
      created: new Date().toISOString(),
    };
    const nextPosts = [nextPost, ...posts];
    savePosts(student.section, nextPosts);
    setPosts(nextPosts);
    setSubject("");
    setBody("");
    setSelectedFiles([]);
  };

  const addReply = (postId: string) => {
    if (!student) return;
    const text = prompt("Write a reply:");
    if (!text?.trim()) return;
    const nextPosts = posts.map((post) =>
      post.id === postId
        ? {
            ...post,
            replies: [
              ...post.replies,
              { name: student.name, text: text.trim() },
            ],
          }
        : post
    );
    savePosts(student.section, nextPosts);
    setPosts(nextPosts);
  };

  const deletePost = async (post: Post) => {
    if (!student || !confirm("Delete this post?")) return;
    for (const item of post.media) await deleteFile(item.key);
    const nextPosts = posts.filter((item) => item.id !== post.id);
    savePosts(student.section, nextPosts);
    setPosts(nextPosts);
  };

  const toggleRecording = async () => {
    if (recorder?.state === "recording") {
      recorder.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      alert("Voice recording is not supported here. Attach an audio file instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks, {
          type: mediaRecorder.mimeType || "audio/webm",
        });
        setSelectedFiles((current) => [
          ...current,
          new File([blob], "voice-note.webm", { type: blob.type }),
        ]);
        stream.getTracks().forEach((track) => track.stop());
      };
      mediaRecorder.start();
      setRecorder(mediaRecorder);
      setRecording(true);
    } catch {
      alert("Allow microphone access to record a voice note.");
    }
  };

  const timetable = student ? timetables[student.section] : undefined;

  return (
    <main className="min-h-[70vh] bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6 flex items-center justify-between">
          <strong className="text-xl text-blue-700">📘 ClassHub</strong>
          {student && <span>Section {student.section}</span>}
        </header>

        {!student ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h1 className="text-2xl font-bold">Welcome to ClassHub</h1>
            <p className="mb-4 mt-2 text-slate-600">
              Enter your name and section to open your class space.
            </p>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Your name"
              className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              value={section}
              onChange={(event) => setSection(event.target.value)}
              placeholder="Section number"
              className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <button
              onClick={joinClass}
              className="rounded-lg bg-blue-700 px-4 py-2 font-bold text-white"
            >
              Open class
            </button>
          </section>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              <button
                onClick={() => setView("discussions")}
                className={`rounded-lg px-4 py-2 ${view === "discussions" ? "bg-blue-700 text-white" : "bg-slate-200"}`}
              >
                Study discussions
              </button>
              <button
                onClick={() => setView("timetable")}
                className={`rounded-lg px-4 py-2 ${view === "timetable" ? "bg-blue-700 text-white" : "bg-slate-200"}`}
              >
                Timetable
              </button>
              <button onClick={leaveClass} className="rounded-lg bg-slate-200 px-4 py-2">
                Change section
              </button>
            </div>

            {view === "discussions" ? (
              <>
                <form
                  onSubmit={submitPost}
                  className="mb-4 rounded-xl border border-slate-200 bg-white p-5"
                >
                  <h2 className="mb-3 text-lg font-bold">Ask a question or share notes</h2>
                  <input
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="Subject (optional)"
                    className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                  <textarea
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    placeholder="Write your topic, question, or notes..."
                    className="mb-3 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf,audio/*"
                    onChange={handleFiles}
                    className="mb-3 w-full"
                  />
                  {selectedFiles.length > 0 && (
                    <p className="mb-3 text-sm text-slate-500">
                      {selectedFiles.length} attachment(s) selected
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={toggleRecording}
                      className="rounded-lg bg-slate-100 px-4 py-2 text-blue-700"
                    >
                      {recording ? "⏹ Stop recording" : "🎙 Record voice note"}
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-blue-700 px-4 py-2 font-bold text-white"
                    >
                      Post to this section
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-slate-500">
                    Posts and attached files are saved in this browser for the prototype.
                  </p>
                </form>

                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <h2 className="mb-2 text-lg font-bold">Class discussion</h2>
                  {posts.length === 0 && (
                    <p className="text-slate-500">
                      No posts yet. Start a discussion for your section.
                    </p>
                  )}
                  {posts.map((post) => (
                    <article key={post.id} className="border-b border-slate-200 py-4 last:border-0">
                      <strong>{post.subject || "Class topic"}</strong>
                      <div className="my-1 text-xs text-slate-500">
                        {post.author} · {new Date(post.created).toLocaleString()}
                      </div>
                      {post.body && <p className="whitespace-pre-wrap">{post.body}</p>}
                      <div className="mt-3 flex flex-wrap gap-3">
                        {post.media.map((item) => (
                          <MediaPreview key={item.key} item={item} />
                        ))}
                      </div>
                      {post.replies.map((reply, index) => (
                        <div key={index} className="mt-2 rounded-lg bg-slate-50 p-2 text-sm">
                          {reply.name}: {reply.text}
                        </div>
                      ))}
                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={() => addReply(post.id)}
                          className="rounded-lg bg-slate-100 px-3 py-2"
                        >
                          Reply
                        </button>
                        {post.author === student.name && (
                          <button
                            onClick={() => deletePost(post)}
                            className="rounded-lg bg-slate-100 px-3 py-2"
                          >
                            Delete my post
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </section>
              </>
            ) : (
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="mb-3 text-lg font-bold">Section timetable — read only</h2>
                {!timetable ? (
                  <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
                    The Excel timetable has not been added yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr>
                          {timetable.headers.map((header) => (
                            <th key={header} className="border border-slate-300 bg-slate-100 p-2 text-left">
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {timetable.rows.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            {row.map((cell, cellIndex) => (
                              <td key={cellIndex} className="border border-slate-300 p-2">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
