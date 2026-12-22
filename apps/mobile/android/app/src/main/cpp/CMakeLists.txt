cmake_minimum_required(VERSION 3.22.1)
project(pokebuddy CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(libnode SHARED IMPORTED)
set_target_properties(libnode PROPERTIES IMPORTED_LOCATION ${NODE_DIR}/bin/${ANDROID_ABI}/libnode.so)

add_library(pokebuddy SHARED host.cpp)
target_include_directories(pokebuddy PRIVATE ${NODE_DIR}/include/node)
target_link_options(pokebuddy PRIVATE "-Wl,-z,max-page-size=16384")
target_link_libraries(pokebuddy libnode log)
