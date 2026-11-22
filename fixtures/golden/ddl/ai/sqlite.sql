

/* Create Tables */

-- AI模型注册
CREATE TABLE [js_ai_model]
(
	[model_code] text NOT NULL,
	[model_name] text NOT NULL,
	[model_provider] text NOT NULL,
	[model_icon] text,
	[model_type] text NOT NULL,
	[model_desc] text,
	[base_url] text,
	[api_key] text,
	[options] text,
	[weight] numeric NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	PRIMARY KEY ([model_code])
);


-- AI智能体
CREATE TABLE [js_ai_agent]
(
	[id] text NOT NULL,
	[agent_name] text,
	[agent_avatar] text,
	[agent_intro] text,
	[model_code] text,
	[system_prompt] text,
	[welcome] text,
	[problem] text,
	[shortcut] text,
	[placeholder] text,
	[options] text,
	[weight] numeric,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([model_code])
	REFERENCES [js_ai_model] ([model_code])
);


-- AI MCP服务表
CREATE TABLE [js_ai_mcp]
(
	[mcp_code] text NOT NULL,
	[mcp_name] text NOT NULL,
	[mcp_desc] text,
	[mcp_type] text NOT NULL,
	[mcp_url] text,
	[options] text,
	[weight] numeric,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	PRIMARY KEY ([mcp_code])
);


-- 智能体与MCP服务关联表
CREATE TABLE [js_ai_agent_mcp]
(
	[agent_id] text NOT NULL,
	[mcp_code] text NOT NULL,
	PRIMARY KEY ([agent_id], [mcp_code]),
	FOREIGN KEY ([agent_id])
	REFERENCES [js_ai_agent] ([id]),
	FOREIGN KEY ([mcp_code])
	REFERENCES [js_ai_mcp] ([mcp_code])
);


-- AI工具注册表
CREATE TABLE [js_ai_tool]
(
	[tool_code] text NOT NULL,
	[tool_name] text NOT NULL,
	[tool_desc] text,
	[tool_type] text NOT NULL,
	[tool_bean] text,
	[mcp_code] text,
	[tool_url] text,
	[tool_method] text,
	[tool_schema] text,
	[options] text,
	[weight] numeric,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	CONSTRAINT pk_ai_tool PRIMARY KEY ([tool_code]),
	FOREIGN KEY ([mcp_code])
	REFERENCES [js_ai_mcp] ([mcp_code])
);


-- 智能体与工具关联表
CREATE TABLE [js_ai_agent_tool]
(
	[agent_id] text NOT NULL,
	[tool_code] text NOT NULL,
	PRIMARY KEY ([agent_id], [tool_code]),
	FOREIGN KEY ([agent_id])
	REFERENCES [js_ai_agent] ([id]),
	FOREIGN KEY ([tool_code])
	REFERENCES [js_ai_tool] ([tool_code])
);


-- AI向量库
CREATE TABLE [js_ai_vector]
(
	[vector_code] text NOT NULL,
	[vector_name] text,
	[vector_desc] text,
	[vector_provider] text,
	[options] text,
	[weight] numeric NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[base_url] text,
	[username] text,
	[password] text,
	CONSTRAINT pk_ai_vector PRIMARY KEY ([vector_code])
);


-- AI向量库业务配置
CREATE TABLE [js_ai_vector_biz]
(
	[biz_type] text NOT NULL,
	[biz_name] text NOT NULL,
	[vector_code] text NOT NULL,
	[model_code] text NOT NULL,
	[index_name] text NOT NULL,
	[dimensions] numeric NOT NULL,
	[top_k] numeric NOT NULL,
	[similarity_threshold] numeric NOT NULL,
	[options] text,
	[weight] numeric NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	CONSTRAINT pk_ai_vector_biz PRIMARY KEY ([biz_type]),
	FOREIGN KEY ([vector_code])
	REFERENCES [js_ai_vector] ([vector_code])
);


-- 智能体与向量库关联表
CREATE TABLE [js_ai_agent_vector]
(
	[agent_id] text NOT NULL,
	[vector_biz_type] text NOT NULL,
	CONSTRAINT pk_ai_agent_vector PRIMARY KEY ([agent_id], [vector_biz_type]),
	FOREIGN KEY ([agent_id])
	REFERENCES [js_ai_agent] ([id]),
	FOREIGN KEY ([vector_biz_type])
	REFERENCES [js_ai_vector_biz] ([biz_type])
);


-- AI聊天对话
CREATE TABLE [js_ai_chat]
(
	[id] text NOT NULL,
	[agent_id] text,
	[chat_title] text,
	[chat_type] text,
	[weight] numeric,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	CONSTRAINT pk_ai_chat PRIMARY KEY ([id]),
	FOREIGN KEY ([agent_id])
	REFERENCES [js_ai_agent] ([id])
);


-- AI聊天消息内容
CREATE TABLE [js_ai_chat_message]
(
	[id] text NOT NULL,
	[conv_id] text NOT NULL,
	[parent_id] text,
	[msg_type] text,
	[msg_text] text,
	[msg_think] text,
	[msg_metadata] text,
	[total_tokens] numeric,
	[total_cost] numeric,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[model_code] text,
	CONSTRAINT pk_ai_chat_message PRIMARY KEY ([id]),
	FOREIGN KEY ([conv_id])
	REFERENCES [js_ai_chat] ([id])
);


-- AI知识库
CREATE TABLE [js_ai_knowledge]
(
	[id] text NOT NULL,
	[office_code] text,
	[know_title] text NOT NULL,
	[know_type] text,
	[know_desc] text,
	[know_icon] text,
	[weight] numeric DEFAULT 0,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	[vector_status] text DEFAULT '0',
	[chunk_count] numeric,
	[result_msg] text,
	CONSTRAINT pk_ai_knowledge PRIMARY KEY ([id])
);


-- AI知识库文件上传表
CREATE TABLE [js_ai_knowledge_upload]
(
	[id] text NOT NULL,
	[file_id] text NOT NULL,
	[file_name] text NOT NULL,
	[file_type] text NOT NULL,
	[file_sort] numeric,
	[biz_key] text,
	[biz_type] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	[corp_code] text DEFAULT '0' NOT NULL,
	[corp_name] text DEFAULT 'JeeSite' NOT NULL,
	CONSTRAINT pk_ai_knowledge_upload PRIMARY KEY ([id])
);



/* Create Indexes */

CREATE INDEX [idx_ai_vector_biz_vc] ON [js_ai_vector_biz] ([vector_code]);
CREATE INDEX [idx_ai_vector_biz_mc] ON [js_ai_vector_biz] ([model_code]);



