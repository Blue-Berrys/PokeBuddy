// Starts Node in this process and carries UTF-8 messages between it and NodeRuntime.kt.
#include <jni.h>

#include <mutex>
#include <queue>
#include <string>
#include <vector>

#include "node.h"
#include "uv.h"

namespace {

std::mutex mutex;
std::queue<std::string> inbox;  // To Node; guarded by mutex.
uv_async_t wake;
bool listening = false;  // Guarded by mutex.

// Used on the Node thread only.
JNIEnv* node_env = nullptr;
jclass runtime_class = nullptr;
jmethodID on_message = nullptr;
v8::Isolate* isolate = nullptr;
v8::Global<v8::Function> listener;
v8::Global<v8::Context> listener_context;

void Deliver(uv_async_t*) {
  std::queue<std::string> messages;
  {
    std::lock_guard<std::mutex> lock(mutex);
    messages.swap(inbox);
  }
  v8::HandleScope scope(isolate);
  v8::Local<v8::Context> context = listener_context.Get(isolate);
  v8::Context::Scope context_scope(context);
  for (; !messages.empty(); messages.pop()) {
    const std::string& text = messages.front();
    v8::Local<v8::Value> argument =
        v8::String::NewFromUtf8(isolate, text.data(), v8::NewStringType::kNormal, static_cast<int>(text.size()))
            .ToLocalChecked();
    // MakeCallback also runs the promises the listener settles.
    (void)node::MakeCallback(isolate, context->Global(), listener.Get(isolate), 1, &argument, {0, 0});
  }
}

void OnMessage(const v8::FunctionCallbackInfo<v8::Value>& args) {
  isolate = args.GetIsolate();
  listener.Reset(isolate, args[0].As<v8::Function>());
  listener_context.Reset(isolate, isolate->GetCurrentContext());
  uv_async_init(node::GetCurrentEventLoop(isolate), &wake, Deliver);
  std::lock_guard<std::mutex> lock(mutex);
  listening = true;
  uv_async_send(&wake);
}

void Send(const v8::FunctionCallbackInfo<v8::Value>& args) {
  v8::String::Utf8Value text(args.GetIsolate(), args[0]);
  jbyteArray bytes = node_env->NewByteArray(text.length());
  node_env->SetByteArrayRegion(bytes, 0, text.length(), reinterpret_cast<const jbyte*>(*text));
  node_env->CallStaticVoidMethod(runtime_class, on_message, bytes);
  node_env->DeleteLocalRef(bytes);
}

void Init(v8::Local<v8::Object> exports) {
  NODE_SET_METHOD(exports, "send", Send);
  NODE_SET_METHOD(exports, "onMessage", OnMessage);
}

NODE_MODULE_LINKED(herdpocket_host, Init)

}  // namespace

extern "C" JNIEXPORT void JNICALL
Java_io_github_blueberrys_herdpocket_NodeRuntime_sendToNode(JNIEnv* env, jclass, jbyteArray message) {
  std::string text(env->GetArrayLength(message), '\0');
  env->GetByteArrayRegion(message, 0, static_cast<jsize>(text.size()), reinterpret_cast<jbyte*>(text.data()));
  std::lock_guard<std::mutex> lock(mutex);
  inbox.push(std::move(text));
  if (listening) uv_async_send(&wake);
}

// Blocks until Node ends.
extern "C" JNIEXPORT jint JNICALL
Java_io_github_blueberrys_herdpocket_NodeRuntime_startNode(JNIEnv* env, jclass clazz, jobjectArray arguments) {
  node_env = env;
  runtime_class = static_cast<jclass>(env->NewGlobalRef(clazz));
  on_message = env->GetStaticMethodID(clazz, "onNodeMessage", "([B)V");

  // libuv needs the arguments next to each other in memory.
  std::string buffer;
  std::vector<size_t> offsets;
  for (jsize i = 0; i < env->GetArrayLength(arguments); ++i) {
    auto argument = static_cast<jstring>(env->GetObjectArrayElement(arguments, i));
    const char* chars = env->GetStringUTFChars(argument, nullptr);
    offsets.push_back(buffer.size());
    buffer.append(chars).push_back('\0');
    env->ReleaseStringUTFChars(argument, chars);
    env->DeleteLocalRef(argument);
  }
  std::vector<char*> argv;
  for (size_t offset : offsets) argv.push_back(buffer.data() + offset);
  argv.push_back(nullptr);
  return node::Start(static_cast<int>(offsets.size()), argv.data());
}
