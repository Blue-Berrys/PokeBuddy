#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Starts Node in this process and carries JSON text between it and NodeRuntime.swift.
@interface NodeHost : NSObject

/// Blocks until Node ends. Messages arrive on the calling thread.
+ (int)runWithArguments:(NSArray<NSString *> *)arguments onMessage:(void (^)(NSString *message))onMessage;

/// From any thread. A message sent before Node listens waits.
+ (void)send:(NSString *)message;

@end

NS_ASSUME_NONNULL_END
