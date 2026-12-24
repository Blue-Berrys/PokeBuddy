// The iOS side of what android/app/src/main/cpp/host.cpp does with JNI. Node sees the same binding.
#import "NodeHost.h"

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
void (^on_message)(NSString *) = nil;
v8::Isolate *isolate = nullptr;
v8::Global<v8::Function> listener;
v8::Global<v8::Context> listener_context;

void Deliver(uv_async_t *) {
  std::queue<std::string> messages;
  {
    std::lock_guard<std::mutex> lock(mutex);
    messages.swap(inbox);
  }
  v8::HandleScope scope(isolate);
  v8::Local<v8::Context> context = listener_context.Get(isolate);
  v8::Context::Scope context_scope(context);
  for (; !messages.empty(); messages.pop()) {
    const std::string &text = messages.front();
    v8::Local<v8::Value> argument =
        v8::String::NewFromUtf8(isolate, text.data(), v8::NewStringType::kNormal, static_cast<int>(text.size()))
            .ToLocalChecked();
    // MakeCallback also runs the promises the listener settles.
    (void)node::MakeCallback(isolate, context->Global(), listener.Get(isolate), 1, &argument, {0, 0});
  }
}

void OnMessage(const v8::FunctionCallbackInfo<v8::Value> &args) {
  isolate = args.GetIsolate();
  listener.Reset(isolate, args[0].As<v8::Function>());
  listener_context.Reset(isolate, isolate->GetCurrentContext());
  uv_async_init(node::GetCurrentEventLoop(isolate), &wake, Deliver);
  std::lock_guard<std::mutex> lock(mutex);
  listening = true;
  uv_async_send(&wake);
}

void Send(const v8::FunctionCallbackInfo<v8::Value> &args) {
  v8::String::Utf8Value text(args.GetIsolate(), args[0]);
  // The Node thread has no run loop that would empty a pool.
  @autoreleasepool {
    NSString *message = [[NSString alloc] initWithBytes:*text length:text.length() encoding:NSUTF8StringEncoding];
    if (message != nil) on_message(message);
  }
}

void Init(v8::Local<v8::Object> exports) {
  NODE_SET_METHOD(exports, "send", Send);
  NODE_SET_METHOD(exports, "onMessage", OnMessage);
}

NODE_MODULE_LINKED(pokebuddy_host, Init)

}  // namespace

@implementation NodeHost

+ (int)runWithArguments:(NSArray<NSString *> *)arguments onMessage:(void (^)(NSString *))onMessage {
  on_message = [onMessage copy];
  // libuv needs the arguments next to each other in memory.
  std::string buffer;
  std::vector<size_t> offsets;
  for (NSString *argument in arguments) {
    offsets.push_back(buffer.size());
    buffer.append(argument.UTF8String).push_back('\0');
  }
  std::vector<char *> argv;
  for (size_t offset : offsets) argv.push_back(buffer.data() + offset);
  argv.push_back(nullptr);
  return node::Start(static_cast<int>(offsets.size()), argv.data());
}

+ (void)send:(NSString *)message {
  std::string text(message.UTF8String, [message lengthOfBytesUsingEncoding:NSUTF8StringEncoding]);
  std::lock_guard<std::mutex> lock(mutex);
  inbox.push(std::move(text));
  if (listening) uv_async_send(&wake);
}

@end
